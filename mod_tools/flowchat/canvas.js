// The canvas with the nodes: view, mouse and keyboard
import { el } from "../../game/dom.js";
import { clean } from "./naming.js";
import { SNAP, snap } from "./model.js";
import { NARROWEST, Panel } from "./panel.js";
import { prefs } from "./preferences.js";
import * as R from "./render.js";
import { fit, lines } from "./widgets.js";

export const ZOOM = [0.1, 2.5];
const MAP = [200, 130], COLLAPSED = R.GROUP_HEAD + 24, START_DRAG = 5, WIDGET = "button, input, textarea, label";
const inside = (x, y, [rx, ry, w, h], more = 0) => x >= rx - more && x <= rx + w + more && y >= ry - more && y <= ry + h + more;
const sorted = (a, b) => a < b ? [a, b] : [b, a];
const same = (a, b) => a && b && a.join() === b.join();

export class Canvas {
  zoom = 1; off = [40, 40];              // screen = dialogue * zoom + off
  width = 0; height = 0;
  selection = new Set(); groups = new Set();   // ids of the nodes and groups that are selected
  panel = null;                          // the open node
  namer = null; noter = null;            // the name or title, and the group notes, being edited
  mouse = [0, 0]; space = false;
  #drag = null; #frame = 0;

  constructor(app) {
    this.app = app;
    this.back = el("canvas", {}); this.over = el("canvas.over", {});
    this.root = el(".sheet", { tabIndex: 0, role: "application", "aria-label": "Nodes" }, this.back, this.over);
    /** Resolves once the canvas has a size. */
    this.ready = new Promise(done => { this.watch = new ResizeObserver(() => { this.#resize(); if (this.width) done(); }); });
    this.watch.observe(this.root);
    const on = (name, act, more) => this.root.addEventListener(name, act, more);
    on("pointerdown", e => this.#press(e));
    on("pointermove", e => this.#motion(e));
    on("pointerup", e => this.#release(e));
    on("pointercancel", () => { if (this.#drag) this.cancel(); });
    on("pointerleave", () => { if (!this.#drag) this.mouse = [-1, -1]; });
    on("mousedown", e => { if (!e.target.closest(WIDGET)) e.preventDefault(); });   // where the focus goes is up to #press
    on("dblclick", e => { if (!e.target.closest(WIDGET)) this.#double(...this.toDoc(...this.#at(e))); });
    on("contextmenu", e => { if (e.target.closest("input, textarea")) return; e.preventDefault(); if (!this.#drag) { this.finishRename(); this.#contextMenu(e); } });
    on("wheel", e => { e.preventDefault(); const by = e.deltaY / [100, 3, 1][e.deltaMode]; if (by) this.zoomAt(...this.#at(e), 1.12 ** -Math.max(-3, Math.min(3, by))); }, { passive: false });
    on("scroll", () => { this.root.scrollTop = this.root.scrollLeft = 0; });
  }
  dispose() { this.watch.disconnect(); cancelAnimationFrame(this.#frame); }
  get doc() { return this.app.doc; }
  get start() { return this.doc.d.start; }
  get dragging() { return Boolean(this.#drag); }
  focus() { this.root.focus({ preventScroll: true }); }

  /* ---- view ---- */

  #resize() {
    const { clientWidth: w, clientHeight: h } = this.root, sharp = window.devicePixelRatio || 1;
    Object.assign(this, { width: w, height: h, sharp });
    for (const c of [this.back, this.over]) { c.width = Math.round(w * sharp); c.height = Math.round(h * sharp); }
    this.#paint();
  }
  toDoc(x, y) { return [(x - this.off[0]) / this.zoom, (y - this.off[1]) / this.zoom]; }
  toScreen(x, y) { return [x * this.zoom + this.off[0], y * this.zoom + this.off[1]]; }
  viewChanged() {
    if (this.panel) { const [x, y] = this.toScreen(...this.panel.node.pos); this.panel.root.style.transform = `translate(${x}px, ${y}px) scale(${this.zoom})`; }
    if (this.namer) this.#placeNamer();
    if (this.noter) this.#placeNoter();
    this.app.zoomed();
    this.draw();
  }
  zoomAt(x, y, factor) {
    const z = Math.min(Math.max(this.zoom * factor, ZOOM[0]), ZOOM[1]);
    this.off = [x - (x - this.off[0]) * z / this.zoom, y - (y - this.off[1]) * z / this.zoom];
    this.zoom = z;
    this.viewChanged();
  }
  /** Zoom to this, keeping the middle where it is. */
  zoomTo(z) { this.zoomAt(this.width / 2, this.height / 2, z / this.zoom); }
  bounds() {
    const rects = [...this.visible().map(n => { const g = this.geo(n); return [...n.pos, g.w, g.h]; }), ...this.doc.d.groups.map(g => this.groupRect(g))];
    if (!rects.length) return [0, 0, 1, 1];
    const x = Math.min(...rects.map(r => r[0])), y = Math.min(...rects.map(r => r[1]));
    return [x, y, Math.max(...rects.map(r => r[0] + r[2])) - x, Math.max(...rects.map(r => r[1] + r[3])) - y];
  }
  fit() {
    const [x, y, w, h] = this.bounds();
    this.zoom = Math.max(ZOOM[0], Math.min(1, (this.width - 100) / w, (this.height - 100) / h));
    this.off = [this.width / 2 - (x + w / 2) * this.zoom, this.height / 2 - (y + h / 2) * this.zoom];
    this.viewChanged();
  }

  /* ---- where everything is ---- */

  closed(n) { return R.closed(n, n.id === this.start); }
  #isOpen(id) { return this.panel?.id === id; }
  /** Size and sockets, in the units of the dialogue. */
  geo(n) { return this.#isOpen(n.id) && this.panel.root.offsetHeight ? this.panel.geo() : this.closed(n); }
  visible() { const hidden = this.doc.hidden(); return this.doc.d.nodes.filter(n => !hidden.has(n.id)); }
  groupRect(g) {
    const still = this.#drag?.kind === "move" && this.#drag.rects.get(g.id);
    if (still) return still;                 // stays put while nodes are dragged in or out
    const nodes = this.doc.d.nodes.filter(n => g.nodes.includes(n.id));
    const x0 = Math.min(...nodes.map(n => n.pos[0])), y0 = Math.min(...nodes.map(n => n.pos[1]));
    const w0 = Math.max(...nodes.map(n => n.pos[0] + this.closed(n).w)) - x0, h0 = Math.max(...nodes.map(n => n.pos[1] + this.closed(n).h)) - y0;
    const x = x0 - R.GROUP_PAD, y = y0 - R.GROUP_PAD - R.GROUP_HEAD, title = R.titleWidth(g.title);
    if (g.collapsed) return [x, y, Math.max(R.WIDTH, title), COLLAPSED];
    const w = Math.max(w0 + 2 * R.GROUP_PAD, title);
    return [x, y, w, h0 + 2 * R.GROUP_PAD + R.GROUP_HEAD + R.groupFoot(g, w)];
  }
  #groupAt(x, y) {
    const all = [...this.doc.d.groups].reverse(), on = g => inside(x, y, this.groupRect(g));
    return all.find(g => this.groups.has(g.id) && on(g)) ?? all.find(on) ?? null;
  }
  titleColor(id) { return id === this.start ? R.GREEN : this.doc.groupOf(id)?.color || R.BLUE; }
  /** Every color that applies. The first is the socket's. */
  #wireColors(ref) { const kinds = this.doc.kinds(ref); return (kinds.length ? kinds : ["default"]).map(k => prefs.colors[k]); }
  /** The rectangle of the collapsed group a node is hidden in, if any. */
  #boxed(id) { const g = this.doc.groupOf(id); return g?.collapsed ? this.groupRect(g) : null; }
  #inTitle(id, y) { return y - this.doc.node(id).pos[1] <= (this.#isOpen(id) ? this.panel.head.offsetHeight : R.HEAD); }
  #inputAt(id) {
    const box = this.#boxed(id);
    if (box) return [box[0], box[1] + box[3] / 2];
    const n = this.doc.node(id), [x, y] = this.geo(n).into;
    return [n.pos[0] + x, n.pos[1] + y];
  }
  #outputAt(ref) {
    const box = this.#boxed(ref[0]);
    if (box) return [box[0] + box[2], box[1] + box[3] / 2];
    const n = this.doc.node(ref[0]), at = this.geo(n).outs.get(R.outKey(ref));
    return at ? [n.pos[0] + at[0], n.pos[1] + at[1]] : null;
  }
  /** Nodes front to back. */
  #inFront() { const rank = n => this.#isOpen(n.id) ? 0 : this.selection.has(n.id) ? 1 : 2; return this.visible().reverse().sort((a, b) => rank(a) - rank(b)); }
  #refs(n) { return n.choices.flatMap((c, i) => c.check ? [[n.id, i], [n.id, i, "fail"]] : [[n.id, i]]); }
  /** What is there, front first: {in: id}, {out: ref}, {node: id}, {group: id} or {}. */
  hit(x, y) {
    const reach = Math.max(9, 11 / this.zoom);
    for (const n of this.#inFront()) {
      const g = this.geo(n), dx = x - n.pos[0], dy = y - n.pos[1], near = p => p && Math.hypot(p[0] - dx, p[1] - dy) < reach;
      const out = this.#refs(n).find(ref => near(g.outs.get(R.outKey(ref))));
      if (out) return { out };
      if (near(g.into)) return { in: n.id };
      if (inside(dx, dy, [0, 0, g.w, g.h])) return { node: n.id };
    }
    const g = this.#groupAt(x, y);
    return g ? { group: g.id } : {};
  }
  #wireHit(x, y) {
    let best = 7 / this.zoom, found = null;
    for (const [ref, target] of this.wires()) {
      const a = this.#outputAt(ref), d = a ? R.wireDistance(a, this.#inputAt(target), x, y) : Infinity;
      if (d < best) { best = d; found = ref; }
    }
    return found;
  }
  /** Links, leaving out those hidden inside one collapsed group. */
  wires() {
    const shut = new Map(this.doc.d.groups.filter(g => g.collapsed).flatMap(g => g.nodes.map(id => [id, g.id])));
    return this.doc.links().filter(([[from], to]) => !shut.has(from) || shut.get(from) !== shut.get(to));
  }
  select(nodes = [], groups = []) { this.selection = new Set(nodes); this.groups = new Set(groups); this.draw(); }

  /* ---- opening nodes ---- */

  openNode(id, { focus = true, expanded = [], notesOpen = false } = {}) {
    this.closeNode(false);
    this.select([id]);
    this.panel = new Panel(this.app, id, expanded, notesOpen);
    this.over.before(this.panel.root);
    this.panel.shown();
    this.viewChanged();
    if (focus) { this.panel.focusFirst(); this.reveal(); }
  }
  closeNode(refocus = true) {
    this.panel?.root.remove();
    this.panel = null;
    this.draw();
    if (refocus) this.focus();
  }
  /** Pan just enough to get the open node on screen. If it is too tall, favor one end. */
  reveal(bottom = false) {
    const { panel } = this;
    requestAnimationFrame(() => {
      if (!panel || panel !== this.panel || this.#drag) return;
      const w = panel.root.offsetWidth * this.zoom, h = panel.root.offsetHeight * this.zoom, [x, y] = this.toScreen(...panel.node.pos), lowest = this.height - h - 15;
      this.off = [this.off[0] + Math.max(15, Math.min(x, this.width - w - 15)) - x, this.off[1] + (bottom ? Math.min(Math.max(15, y), lowest) : Math.max(15, Math.min(y, lowest))) - y];
      this.viewChanged();
    });
  }
  /** Pans while a response is dragged past the edge, as far as the open node reaches. */
  scrollBy(by) {
    const y = this.toScreen(...this.panel.node.pos)[1], h = this.panel.root.offsetHeight * this.zoom;
    if (by < 0 ? y < 15 : y + h > this.height - 15) { this.off[1] -= by; this.viewChanged(); }
  }
  /** After undo or loading: drop anything that no longer exists. */
  rebuild() {
    R.forget();
    this.finishRename(false);
    this.#drag = null;
    const there = new Set(this.visible().map(n => n.id));
    this.selection = new Set([...this.selection].filter(id => there.has(id)));
    this.groups = new Set([...this.groups].filter(id => this.doc.group(id)));
    if (this.panel) {
      const { id, expanded, notesOpen } = this.panel, kept = [this.selection, this.groups];
      this.closeNode(false);
      if (there.has(id)) { this.openNode(id, { focus: false, expanded, notesOpen }); this.select(...kept); }
    }
    this.draw();
  }

  /* ---- drawing ---- */

  draw() { this.#frame ||= requestAnimationFrame(() => this.#paint()); }
  #paint() {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    if (!this.width) return;
    const [c, o] = [this.back, this.over].map(e => e.getContext("2d")), { zoom, off, width, height, sharp } = this, d = this.#drag;
    const scaled = c => c.setTransform(zoom * sharp, 0, 0, zoom * sharp, off[0] * sharp, off[1] * sharp), plain = c => c.setTransform(sharp, 0, 0, sharp, 0, 0);
    plain(c);
    c.fillStyle = R.BACK;
    c.fillRect(0, 0, width, height);
    let step = SNAP * zoom;
    while (step < 16) step *= 5;
    c.fillStyle = R.DOT;
    for (let x = ((off[0] % step) + step) % step; x < width; x += step) for (let y = ((off[1] % step) + step) % step; y < height; y += step) c.fillRect(x, y, 1.5, 1.5);

    scaled(c);
    const joining = d?.kind === "move" ? this.#joining() : new Set();
    const group = g => R.drawGroup(c, this.groupRect(g), g, { selected: this.groups.has(g.id), joining: joining.has(g.id), color: g.color || R.BLUE, editing: this.noter?.id === g.id });
    for (const g of this.doc.d.groups) if (!g.collapsed) group(g);
    for (const [ref, target] of this.wires()) {
      const from = d?.kind === "wire" && same(ref, d.ref) ? null : this.#outputAt(ref);
      if (from) R.drawWire(c, from, this.#inputAt(target), this.#wireColors(ref));
    }
    for (const g of this.doc.d.groups) if (g.collapsed) group(g);
    for (const n of this.#inFront().reverse()) if (!this.#isOpen(n.id)) { R.drawNode(c, n, n.id === this.start, this.selection.has(n.id), this.titleColor(n.id)); this.#sockets(c, n); }
    plain(c);
    this.#drawMap(c);

    // Above the open node
    plain(o);
    o.clearRect(0, 0, width, height);
    scaled(o);
    if (this.panel) { const n = this.panel.node, g = this.geo(n); this.#sockets(o, n); R.drawGrip(o, n.pos[0] + g.w - 2, n.pos[1] + g.h - 2); }
    if (d?.kind === "wire" && this.#outputAt(d.ref)) R.drawWire(o, this.#outputAt(d.ref), d.aim ? this.#inputAt(d.aim) : this.toDoc(...this.mouse), this.#wireColors(d.ref));
    if (d?.kind === "box" && d.moved) {
      const [x, y] = d.at, [x2, y2] = this.toDoc(...this.mouse);
      o.beginPath(); o.rect(x, y, x2 - x, y2 - y);
      o.fillStyle = "rgb(71 114 179 / 0.2)"; o.fill();
      o.strokeStyle = "#4772b3"; o.lineWidth = 1 / zoom; o.stroke();
    }
  }
  #sockets(c, n) {
    const g = this.geo(n), [x, y] = n.pos;
    if (g.into) R.drawSocket(c, x + g.into[0], y + g.into[1], undefined, this.#drag?.kind === "wire" && this.#drag.aim === n.id);
    for (const ref of this.#refs(n)) { const p = g.outs.get(R.outKey(ref)); if (p) R.drawSocket(c, x + p[0], y + p[1], this.#wireColors(ref)[0]); }
  }

  /* ---- overview map ---- */

  /** {x, y, scale, bounds}, or null when everything is already in view. */
  #map() {
    const bounds = this.bounds(), [bx, by, bw, bh] = bounds, [x0, y0] = this.toScreen(bx, by), [x1, y1] = this.toScreen(bx + bw, by + bh);
    if (x0 >= 0 && y0 >= 0 && x1 <= this.width && y1 <= this.height) return null;
    return { x: this.width - MAP[0] - 12, y: this.height - MAP[1] - 12, scale: Math.min(MAP[0] / bw, MAP[1] / bh, 0.2), bounds };
  }
  #drawMap(c) {
    const m = this.#map();
    if (!m) return;
    const { x, y, scale: s, bounds: [bx, by] } = m, rect = ([rx, ry, w, h], color, least = 0) => { c.fillStyle = color; c.fillRect(x + (rx - bx) * s, y + (ry - by) * s, Math.max(least, w * s), Math.max(least, h * s)); };
    c.save();
    c.beginPath(); c.rect(x, y, ...MAP); c.clip();
    c.fillStyle = "rgb(0 0 0 / 0.55)"; c.fill();
    for (const g of this.doc.d.groups) rect(this.groupRect(g), `rgb(255 255 255 / ${g.collapsed ? 0.5 : 0.15})`);
    for (const n of this.visible()) { const g = this.geo(n); rect([...n.pos, g.w, g.h], this.titleColor(n.id), 2); }
    const [vx, vy] = this.toDoc(0, 0);
    c.strokeStyle = "rgb(255 255 255 / 0.6)"; c.lineWidth = 1;
    c.strokeRect(x + (vx - bx) * s, y + (vy - by) * s, this.width / this.zoom * s, this.height / this.zoom * s);
    c.restore();
  }
  #mapJump(x, y) {
    const { x: mx, y: my, scale, bounds: [bx, by] } = this.#drag.map;
    this.off = [this.width / 2 - (bx + (x - mx) / scale) * this.zoom, this.height / 2 - (by + (y - my) / scale) * this.zoom];
    this.viewChanged();
  }

  /* ---- mouse ---- */

  #at(e) { const r = this.root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  #press(e) {
    if (e.target.closest(".noter, .namer") || this.#drag) return;
    this.finishRename();
    if (e.target.closest(WIDGET) && e.button !== 1) return;
    const [x, y] = this.mouse = this.#at(e), at = this.toDoc(x, y), hit = this.hit(...at), inOpen = hit.node && this.#isOpen(hit.node), onTitle = Boolean(hit.node && this.#inTitle(hit.node, at[1]));
    const start = { at, press: [x, y], moved: false, button: e.button };
    if (e.button === 1 || e.button === 0 && this.space) this.#drag = { kind: "pan", off: [...this.off], ...start };
    else if (e.button === 0) {
      const map = this.#map(), openSocket = hit.in && this.#isOpen(hit.in) || hit.out && this.#isOpen(hit.out[0]);
      // The open node and its sockets are in front of the map
      if (map && !inOpen && !openSocket && inside(x, y, [map.x, map.y, ...MAP])) { this.#drag = { kind: "map", map, ...start }; this.#mapJump(x, y); }
      else if (hit.out) this.#drag = { kind: "wire", ref: hit.out, aim: null, lifted: false, ...start };
      else if (hit.in && this.#lastWireInto(hit.in)) this.#drag = { kind: "wire", ref: this.#lastWireInto(hit.in), aim: hit.in, lifted: true, ...start };
      else if (hit.node && this.#onCorner(hit.node, ...at)) { const g = this.geo(this.doc.node(hit.node)); this.#drag = { kind: "size", id: hit.node, w: g.w, h: g.h, ...start }; }
      else if (hit.group && this.#onTriangle(hit.group, ...at)) this.toggleGroup(hit.group);
      else if (hit.group && this.#onNotes(hit.group, ...at)) return this.editNotes(hit.group);
      else if (hit.group && this.#onSwatch(hit.group, ...at)) this.colorMenu(hit.group);
      else if (hit.node || hit.group) {
        const chosen = hit.node ? this.selection : this.groups, id = hit.node ?? hit.group;
        if (e.shiftKey || e.ctrlKey || e.metaKey) { if (!chosen.delete(id)) chosen.add(id); } else {
          if (!chosen.has(id)) this.select(hit.node ? [id] : [], hit.node ? [] : [id]);
          this.#drag = this.#startMove(hit, onTitle, start);
        }
      } else if (!hit.in) {
        this.closeNode();
        if (!e.shiftKey) this.select();
        this.#drag = { kind: "box", kept: [new Set(this.selection), new Set(this.groups)], ...start };
      }
      if (!inOpen || onTitle) this.focus();     // so that Delete means the node
    }
    if (this.#drag) { try { this.root.setPointerCapture(e.pointerId); } catch { /* not from a real pointer */ } this.root.classList.toggle("panning", this.#drag.kind === "pan"); }
    this.draw();
  }
  /** Groups being moved whole keep their nodes. Other nodes join and leave groups by where they are. */
  #startMove(hit, onTitle, start) {
    const whole = new Set(this.doc.d.groups.filter(g => this.groups.has(g.id) || g.nodes.length > 1 && g.nodes.every(id => this.selection.has(id))).map(g => g.id));
    const rects = new Map(this.doc.d.groups.filter(g => !whole.has(g.id)).map(g => [g.id, this.groupRect(g)])), within = new Set([...whole].flatMap(id => this.doc.group(id).nodes));
    return { kind: "move", hit, onTitle, rects, loose: [...this.selection].filter(id => !within.has(id)), from: new Map([...new Set([...this.selection, ...within])].map(id => [id, [...this.doc.node(id).pos]])), ...start };
  }
  /** A Map of each node being dragged to the group its middle is over, or null. */
  #landing() {
    return new Map(this.#drag.loose.map(id => {
      const n = this.doc.node(id), g = this.closed(n), own = this.doc.groupOf(id)?.id, over = [...this.#drag.rects].filter(([, r]) => inside(n.pos[0] + g.w / 2, n.pos[1] + g.h / 2, r)).map(x => x[0]);
      return [id, over.includes(own) ? own : over.at(-1) ?? null];
    }));
  }
  #joining() { return new Set(this.#drag.moved ? [...this.#landing()].filter(([id, g]) => g != null && id !== this.start).map(x => x[1]) : []); }
  #regroup() {
    for (const [id, to] of this.#landing()) {
      const g = to == null ? null : this.doc.group(to);      // null too when its last node was just dragged out
      if (g?.collapsed && !g.nodes.includes(id)) {
        const nodes = g.nodes.map(i => this.doc.node(i));    // keep the box where it is
        this.doc.node(id).pos = snap(Math.min(...nodes.map(n => n.pos[0])), Math.max(...nodes.map(n => n.pos[1] + this.closed(n).h)) + 20);
        if (this.#isOpen(id)) this.closeNode();
      }
      this.doc.putInGroup(id, g ? to : null);
    }
    const hidden = this.doc.hidden();
    this.select([...this.selection].filter(id => !hidden.has(id)), [...this.groups].filter(id => this.doc.group(id)));
  }
  #onTriangle(id, x, y) { const [gx, gy] = this.groupRect(this.doc.group(id)); return x <= gx + R.GROUP_EDGE - 6 && y <= gy + R.GROUP_HEAD; }
  #onCorner(id, x, y) { const n = this.doc.node(id), g = this.geo(n), reach = Math.max(R.CORNER, 8 / this.zoom); return x >= n.pos[0] + g.w - reach && y >= n.pos[1] + g.h - reach; }
  /** On a group's Notes button, or the notes above it. */
  #onNotes(id, x, y) {
    const g = this.doc.group(id), rect = this.groupRect(g), [gx, gy, w, h] = rect, button = R.notesButton(rect), top = gy + h - R.GROUP_PAD - R.groupFoot(g, w);
    return !g.collapsed && (inside(x, y, button) || Boolean(g.notes.trim()) && y >= top && y <= button[1] && x >= gx + R.GROUP_PAD && x <= gx + w - R.GROUP_PAD);
  }
  #onSwatch(id, x, y) { return inside(x, y, R.swatch(this.groupRect(this.doc.group(id))), 4); }
  #resizeNode(d, x, y) {
    const n = this.doc.node(d.id), w = Math.round(d.w + (x - d.press[0]) / this.zoom), h = Math.round(d.h + (y - d.press[1]) / this.zoom);
    if (this.#isOpen(d.id)) {
      const wide = Math.max(w, NARROWEST);
      n.open_size = [wide, Math.max(h, this.panel.leastHeight(wide))];
      this.panel.applySize();
    } else {
      n.size = [Math.max(w, R.SMALLEST), 1];     // as short as what is in it allows
      n.size = [n.size[0], Math.max(h, Math.round(this.closed(n).h))];
    }
  }
  #double(x, y) {
    this.#drag = null;
    const hit = this.hit(x, y);
    if (hit.node && this.#inTitle(hit.node, y)) this.startRename("node", hit.node);
    else if (hit.group && !this.#onTriangle(hit.group, x, y) && !this.#onSwatch(hit.group, x, y) && y <= this.groupRect(this.doc.group(hit.group))[1] + R.GROUP_HEAD) this.startRename("group", hit.group);
  }
  #lastWireInto(id) { return this.doc.links().findLast(([, target]) => target === id)?.[0] ?? null; }

  #motion(e) {
    const [x, y] = this.mouse = this.#at(e), d = this.#drag;
    if (!d || !d.moved && Math.hypot(x - d.press[0], y - d.press[1]) < START_DRAG) return;
    const first = !d.moved, at = this.toDoc(x, y);
    d.moved = true;
    if (d.kind === "pan") this.off = [d.off[0] + x - d.press[0], d.off[1] + y - d.press[1]];
    else if (d.kind === "map") this.#mapJump(x, y);
    else if (d.kind === "move") {
      if (first) this.doc.checkpoint();
      for (const [id, [px, py]] of d.from) this.doc.node(id).pos = snap(px + at[0] - d.at[0], py + at[1] - d.at[1]);
    } else if (d.kind === "size") { if (first) this.doc.checkpoint(); this.#resizeNode(d, x, y); }
    else if (d.kind === "wire") {
      const hit = this.hit(...at);
      d.aim = hit.in ?? hit.node ?? hit.out?.[0] ?? null;
      if (d.aim === this.start || d.aim === d.ref[0] && !hit.in) d.aim = null;     // a node links to itself only by its own input
    } else if (d.kind === "box") {
      const [x0, x1] = sorted(d.at[0], at[0]), [y0, y1] = sorted(d.at[1], at[1]), over = ([rx, ry, w, h]) => rx < x1 && rx + w > x0 && ry < y1 && ry + h > y0, holds = ([rx, ry, w, h]) => x0 < rx && rx + w < x1 && y0 < ry && ry + h < y1;
      this.groups = new Set([...d.kept[1], ...this.doc.d.groups.filter(g => (g.collapsed ? over : holds)(this.groupRect(g))).map(g => g.id)]);
      this.selection = new Set([...d.kept[0], ...this.visible().filter(n => { const g = this.geo(n); return over([...n.pos, g.w, g.h]); }).map(n => n.id)]);
    }
    this.viewChanged();
  }
  #release(e) {
    const d = this.#drag;
    if (!d || e.button !== d.button) return;
    this.#motion(e);
    this.root.classList.remove("panning");
    if (d.kind === "move" && d.moved) {
      if (this.#landing().get(this.start) != null) { this.cancel(); return this.#refuseStart(); }     // puts everything back where it was
      this.#regroup();
    }
    this.#drag = null;
    if (d.kind === "move") {
      const { node, group } = d.hit;
      if (d.moved) this.app.changed();
      else if (group != null) { this.closeNode(); this.select([], [group]); }
      else if (d.onTitle) { if (!this.#isOpen(node)) this.closeNode(); this.select([node]); }
      else if (!this.#isOpen(node)) this.openNode(node);
    } else if (d.kind === "size") { if (d.moved) this.app.changed(); else { this.closeNode(); this.select([d.id]); } }
    else if (d.kind === "wire" && d.moved) {
      if (d.aim || d.lifted) { this.doc.link(d.ref, d.aim ?? ""); this.app.changed(); }
      else { const at = this.toDoc(...this.mouse), hit = this.hit(...at); if (hit.group || !Object.keys(hit).length) this.addNode(at, d.ref); }
    }
    this.draw();
  }

  /* ---- commands ---- */

  addNode(at = null, from = null) {
    const [x, y] = this.mouse;
    at ??= x > 0 && x < this.width && y > 0 && y < this.height ? this.toDoc(x, y) : this.toDoc(this.width / 2 - 200, this.height / 3);
    // The input socket of the new node lands on the pointer, as near as the grid allows
    const g = this.#groupAt(...at), n = this.doc.addNode([at[0], at[1] - R.HEAD - 13], from, g && !g.collapsed ? g.id : null);
    this.openNode(n.id);
    this.app.changed();
  }
  #others() { return [...this.selection].filter(id => id !== this.start); }
  deleteSelected() {
    const had = this.selection.has(this.start);
    if (this.#others().length || this.groups.size) { this.doc.delete(this.#others(), [...this.groups]); this.rebuild(); this.focus(); this.app.changed(); }
    if (had) this.app.say("START cannot be deleted.");
  }
  duplicateSelected() {
    const had = this.selection.has(this.start);
    if (this.#others().length || this.groups.size) {
      const { nodes, groups } = this.doc.duplicate(this.#others(), [...this.groups]);
      this.closeNode();
      this.select(nodes, groups);
      this.rebuild();
      this.app.changed();
    }
    if (had) this.app.say("START cannot be duplicated.");
  }
  /** Put the selected nodes in a new group, or in the one group selected with them. */
  groupSelected() {
    if (!this.selection.size) return this.app.say("Select nodes first.");
    if (this.selection.has(this.start)) return this.#refuseStart("Select other nodes only.");
    let id;
    if (this.groups.size === 1) { this.doc.checkpoint(); [id] = this.groups; for (const n of this.selection) this.doc.putInGroup(n, id); } else ({ id } = this.doc.makeGroup(this.selection));
    this.closeNode();
    this.select([], [id]);
    this.rebuild();
    this.app.changed();
    if (this.doc.group(id).title === "Group") this.startRename("group", id);
  }
  toggleGroup(id) {
    this.doc.setGroup(id, { collapsed: !this.doc.group(id).collapsed });
    this.select([], [id]);
    this.rebuild();
    this.app.changed();
  }
  colorMenu(id) {
    this.select([], [id]);
    const g = this.doc.group(id), [x, y, w] = R.swatch(this.groupRect(g)), [sx, sy] = this.toScreen(x, y), r = this.root.getBoundingClientRect(), size = w * this.zoom;
    this.app.colorMenu(new DOMRect(r.left + sx, r.top + sy, size, size), g.color, color => { if (this.doc.group(id) && color !== this.doc.group(id).color) { this.doc.setGroup(id, { color }); this.app.changed(); } });
  }
  #deleteGroup(id, nodes = false) { this.doc.delete(nodes ? this.doc.group(id).nodes : [], [id]); this.rebuild(); this.app.changed(); }
  goTo(id, response = null) {
    this.app.showPage("dialogue");
    const g = this.doc.groupOf(id);
    if (g?.collapsed) this.toggleGroup(g.id);
    this.openNode(id);
    if (response != null) this.panel.rows[response]?.text.focus({ preventScroll: true });
  }

  /* ---- editing in place: names, titles and notes of groups ---- */

  startRename(kind, id) {
    this.finishRename();
    const box = el("input.namer", { type: "text", spellcheck: false, value: kind === "node" ? id : this.doc.group(id).title, "aria-label": kind === "node" ? "Name" : "Title" });
    this.namer = { box, kind, id };
    box.onkeydown = e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); this.finishRename(true, true); } };
    // The box also loses the focus when the whole window does. Keep editing then
    box.onblur = () => setTimeout(() => { if (this.namer?.box === box && document.activeElement !== box) this.finishRename(); });
    box.classList.toggle("centered", kind === "group");
    this.root.append(box);
    this.#placeNamer();
    box.focus({ preventScroll: true });
    box.select();
  }
  #placeNamer() {
    const { box, kind, id } = this.namer;
    let x, y, w;
    if (kind === "node") { const n = this.doc.node(id); [x, y] = n.pos; w = this.geo(n).w; } else { [x, y, w] = this.groupRect(this.doc.group(id)); x += R.GROUP_EDGE; w -= 2 * R.GROUP_EDGE; y += (R.GROUP_HEAD - 30 / this.zoom) / 2; }
    const [sx, sy] = this.toScreen(x, y);
    Object.assign(box.style, { left: sx + "px", top: sy + "px", width: Math.max(180, w * this.zoom) + "px" });
  }
  editNotes(id) {
    this.finishRename();
    const box = lines(this.doc.group(id).notes, "Notes for this group", text => { this.doc.checkpoint(["group notes", id]); this.doc.group(id).notes = text; this.app.changed(); }, { least: 80 });
    box.classList.add("noter");
    this.noter = { box, id };
    this.root.append(box);
    this.#placeNoter();
    fit(box);
    box.focus({ preventScroll: true });
    this.draw();
  }
  #placeNoter() {
    const { box, id } = this.noter, g = this.doc.group(id), [x, y, w, h] = this.groupRect(g), [sx, sy] = this.toScreen(x + R.GROUP_PAD, y + h - R.GROUP_PAD - R.groupFoot(g, w));
    Object.assign(box.style, { left: sx + "px", top: sy + "px", width: Math.max(260, (w - 2 * R.GROUP_PAD) * this.zoom) + "px" });
  }
  /** End any editing in place. keep: go on editing if the name won't do. */
  finishRename(commit = true, keep = false) {
    if (this.noter) { const { box } = this.noter; this.noter = null; box.remove(); this.focus(); this.draw(); }
    const n = this.namer;
    if (!n) return;
    let text = n.box.value.trim();
    if (commit && n.kind === "node") {
      text = clean(text);
      const problem = this.doc.renameProblem(new Map([[n.id, text]]));
      if (problem) {
        this.app.say(problem);
        if (keep) return n.box.classList.add("bad");
        commit = false;
      }
    }
    const had = document.activeElement === n.box || document.activeElement === document.body;
    this.namer = null;
    n.box.remove();
    if (had) this.focus();
    if (commit && n.kind === "node" && text !== n.id) this.renameNodes(new Map([[n.id, text]]));
    else if (commit && n.kind === "group" && text !== this.doc.group(n.id).title) { this.doc.setGroup(n.id, { title: text }); this.app.changed(); }
  }
  renameNodes(names) {
    this.doc.rename(names);
    const to = id => names.get(id) ?? id;
    this.selection = new Set([...this.selection].map(to));
    this.panel?.showName(to(this.panel.id));
    R.forget();
    this.app.changed();
  }
  renameFromGroups() {
    if (!this.groups.size) return this.app.say("Select a group first.");
    const names = this.doc.namesFromGroups([...this.groups].sort((a, b) => a - b)), all = [...names];
    const problem = all.some(([, name]) => !name) ? "Give the group a title first." : this.doc.renameProblem(names);
    if (problem) return this.app.say(problem);
    if (all.some(([was, is]) => was !== is)) this.renameNodes(names);
    this.app.say(`Renamed ${all.length} node${all.length === 1 ? "" : "s"}.`);
  }
  #refuseStart(more = "") { this.app.tell("NOT IN A GROUP", ["The START node cannot be in a group.", more].filter(Boolean)); }

  #contextMenu(e) {
    const at = this.toDoc(...this.#at(e)), hit = this.hit(...at), wire = hit.group || !Object.keys(hit).length ? this.#wireHit(...at) : null, anchor = new DOMRect(e.clientX, e.clientY, 0, 0);
    if (wire) return this.app.menu(anchor, [["Unlink", () => { this.doc.link(wire, ""); this.app.changed(); }]]);
    if (hit.group) {
      const id = hit.group, shut = this.doc.group(id).collapsed;
      if (!this.groups.has(id)) this.select([], [id]);
      return this.app.menu(anchor, [["Edit title", () => this.startRename("group", id)], ["Color", () => this.colorMenu(id)], [shut ? "Expand" : "Collapse", () => this.toggleGroup(id)],
        ...(shut ? [] : [["Add NPC node", () => this.addNode(at)]]), ["Group node rename", () => this.renameFromGroups()], ["Ungroup", () => this.#deleteGroup(id)], ["Delete with nodes", () => this.#deleteGroup(id, true)]]);
    }
    const id = hit.node ?? hit.in ?? hit.out?.[0];
    if (!id) return this.app.menu(anchor, [["Add NPC node", () => this.addNode(at)]]);
    if (!this.selection.has(id)) this.select([id]);
    const many = this.selection.size > 1 ? ` ${this.selection.size} nodes` : "";
    this.app.menu(anchor, [["Open", () => this.openNode(id)], ["Rename", () => this.startRename("node", id)], ["Group", () => this.groupSelected()], ["Test-run from here", () => this.app.testRun(id)],
      [id === this.start ? "Add situation" : "Add response", () => { if (!this.#isOpen(id)) this.openNode(id); this.panel.addResponse(); }], ["Duplicate" + many, () => this.duplicateSelected()], ["Delete" + many, () => this.deleteSelected()]]);
  }

  /* ---- keyboard ---- */

  /** Escape: abandon a drag, otherwise close what is open. */
  cancel() {
    if (this.namer || this.noter) return this.finishRename(false);
    const d = this.#drag;
    this.#drag = null;
    this.root.classList.remove("panning");
    if (!d) this.closeNode();
    else if ((d.kind === "move" || d.kind === "size") && d.moved) { this.doc.undo(); this.doc.future.pop(); this.panel?.applySize(); this.viewChanged(); }
    else if (d.kind === "pan") { this.off = d.off; this.viewChanged(); }
    this.draw();
  }
  /** A key while the canvas itself has the focus. Returns whether it meant something. */
  key(e, ctrl) {
    if (this.#drag) return false;
    const act = ctrl ? { a: () => this.select(this.visible().map(n => n.id), this.doc.d.groups.map(g => g.id)), j: () => this.groupSelected() }[e.key.toLowerCase()]
      : e.shiftKey && { a: () => this.addNode(), d: () => this.duplicateSelected() }[e.key.toLowerCase()]
      || { " ": () => { this.space = true; }, Delete: () => this.deleteSelected(), Backspace: this.app.mac && (() => this.deleteSelected()), Home: () => this.fit(), Enter: this.selection.size === 1 && (() => this.openNode([...this.selection][0])) }[e.key];
    if (!act) return false;
    act();
    this.draw();
    return true;
  }
}
