import { el } from "../../game/dom.js";
import { panel } from "../../game/panels.js";
import { HEADERS, LISTS, clear, insert, linkAt, look, mark, safeLink, setLink, shape, toBlocks, toValue } from "./rich.js";

const BLOCKS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "BLOCKQUOTE", "PRE", "SECTION", "ARTICLE", "TR", "TABLE", "TBODY", "DL", "DT", "DD", "FIGURE", "HEADER", "FOOTER", "MAIN"]), SKIP = new Set(["STYLE", "SCRIPT", "TITLE", "HEAD", "TEMPLATE", "NOSCRIPT"]);
const TAGS = { B: "b", STRONG: "b", I: "i", EM: "i", U: "u", INS: "u", S: "s", STRIKE: "s", DEL: "s" }, CANONICAL = "p, h1, h2, h3, li";

/* ---- between the page and the blocks ---- */

/** Elements for some blocks. Only made of what rich.js knows, whatever was pasted. */
function build(blocks) {
  const out = [];
  for (const { as, runs } of blocks) {
    const inner = runs.map(r => {
      let e = document.createTextNode(r.t);
      for (const k of ["s", "u", "i", "b"]) if (r[k]) e = el(k, {}, e);
      return r.to ? el("a", { href: r.to, rel: "noopener noreferrer", title: r.to + "\nCtrl+click to open" }, e) : e;
    });
    const line = el(LISTS.includes(as) ? "li" : as ?? "p", {}, ...(inner.length ? inner : [el("br")]));
    if (!LISTS.includes(as)) out.push(line); else if (out.at(-1)?.localName === as) out.at(-1).append(line); else out.push(el(as, {}, line));
  }
  return out;
}

/** Read what the browser has made of it: {blocks, place(node, offset)}. pasted: from another page, where spaces and line breaks in the source mean nothing. */
function read(root, pasted = false) {
  const blocks = [], texts = new Map(), points = new Map();
  let open = false, again = false;   // whether words go on in the last block, and whether there was a line break in it
  const begin = as => { blocks.push({ ...(as ? { as } : {}), runs: [] }); open = true; again = false; }, size = () => blocks.at(-1)?.runs.reduce((n, r) => n + r.t.length, 0) ?? 0, here = () => ({ b: Math.max(0, blocks.length - 1), at: size() });
  const walk = (node, as, list, marks, inside) => {
    const all = [];
    points.set(node, all);
    for (const n of node.childNodes) {
      all.push(here());
      if (n.nodeType === 3) {
        let t = pasted ? n.data.replace(/\s+/g, " ") : n.data.replace(/[\n\u00a0]/g, " ");
        if (pasted && (!open || !size() || again)) t = t.trimStart();
        if (!t) { texts.set(n, here()); continue; }
        if (!open || again) begin(as);
        texts.set(n, here());
        blocks.at(-1).runs.push({ t, ...marks });
      } else if (n.nodeType !== 1 || SKIP.has(n.nodeName)) continue;
      else if (n.nodeName === "BR") { if (!open || again) begin(as); again = true; }
      else if (n.nodeName === "UL" || n.nodeName === "OL") { if (!(inside && open && !size())) open = false; walk(n, as, n.localName, marks, inside); open = false; }
      else if (BLOCKS.has(n.nodeName)) {
        const own = n.nodeName === "LI" ? list ?? "ul" : LISTS.includes(as) ? as : /^H\d$/.test(n.nodeName) ? HEADERS[Math.min(3, Number(n.nodeName[1])) - 1] : as;
        const nested = [...n.children].some(c => BLOCKS.has(c.nodeName) || c.nodeName === "UL" || c.nodeName === "OL");
        if (inside && open && !size() && !again) { if (own) blocks.at(-1).as = own; } else if (pasted && nested) open = false; else begin(own);
        walk(n, own, list, marks, true);
        open = false; again = false;
      } else {
        const { fontWeight: w, fontStyle, textDecoration: d, textDecorationLine: l } = n.style ?? {}, to = n.nodeName === "A" && safeLink(n.getAttribute("href")), key = n.nodeName === "B" && w === "normal" ? null : TAGS[n.nodeName];
        walk(n, as, list, { ...marks, ...(key ? { [key]: true } : {}), ...(w === "bold" || Number(w) >= 600 ? { b: true } : {}), ...(fontStyle === "italic" ? { i: true } : {}), ...(/underline/.test((d ?? "") + l) && !to ? { u: true } : {}), ...(/line-through/.test((d ?? "") + l) ? { s: true } : {}), ...(to ? { to } : {}) }, inside);
      }
    }
    all.push(here());
  };
  walk(root, undefined, null, {}, false);
  if (!blocks.length) blocks.push({ runs: [] });
  const place = (node, offset) => {
    while (node.nodeType === 1 && node.childNodes[offset]?.nodeType === 1 && node.childNodes[offset].nodeName !== "BR") { node = node.childNodes[offset]; offset = 0; }
    if (node.nodeType === 1 && node.childNodes[offset]?.nodeType === 3) { node = node.childNodes[offset]; offset = 0; }
    if (node.nodeType === 3) { const t = texts.get(node) ?? { b: 0, at: 0 }; return { b: t.b, at: t.at + offset }; }
    return points.get(node)?.[offset] ?? points.get(node)?.at(-1) ?? { b: 0, at: 0 };
  };
  return { blocks, place };
}

/** What is chosen in a box: [from, to], or null. */
export function chosen(box, { place } = read(box)) {
  const s = getSelection(), r = s.rangeCount && s.getRangeAt(0);
  return r && box.contains(r.startContainer) && box.contains(r.endContainer) ? [place(r.startContainer, r.startOffset), place(r.endContainer, r.endOffset)] : null;
}
/** Choose from one place to another, in a box that has just been filled. */
export function choose(box, [from, to]) {
  const lines = box.querySelectorAll(CANONICAL), spot = ({ b, at }) => {
    const line = lines[Math.min(b, lines.length - 1)], walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    let last = null;
    for (let n; (n = walker.nextNode()); last = n) { if (at <= n.data.length) return [n, at]; at -= n.data.length; }
    return last ? [last, last.data.length] : [line, 0];
  };
  getSelection().setBaseAndExtent(...spot(from), ...spot(to));
}

/* ---- a box to write in ---- */

/** set(value) is called with what is written. d is the Designer. */
export function richBox(d, { value, prompt, label, set }) {
  const box = el(".rich", { contentEditable: "true", spellcheck: true, role: "textbox", "aria-multiline": "true", "aria-label": label });
  box.dataset.prompt = prompt ?? "";
  const bare = () => box.classList.toggle("empty", !box.textContent && !box.querySelector("h1, h2, h3, li") && box.querySelectorAll("p, div").length < 2);
  const fill = blocks => { box.replaceChildren(...build(blocks)); bare(); };
  fill(toBlocks(value ?? ""));
  /** Change it: act(blocks, from, to) gives new blocks, and maybe where to go. */
  box.change = (act, at = chosen(box)) => {
    const { blocks } = read(box), [from, to] = at ?? [{ b: 0, at: 0 }, { b: 0, at: 0 }], [next, go] = act(blocks, from, to);
    d.history.cut();
    fill(next); box.focus({ preventScroll: true }); choose(box, go ?? [from, to]);
    set(toValue(next));
    d.history.cut();
    d.format.show();
  };
  box.oninput = () => { if (!box.firstElementChild && !box.textContent) { fill([{ runs: [] }]); choose(box, [{ b: 0, at: 0 }, { b: 0, at: 0 }]); } bare(); set(toValue(read(box).blocks)); };
  box.addEventListener("beforeinput", e => {
    const act = { insertLineBreak: () => document.execCommand("insertParagraph"), historyUndo: () => d.undo(), historyRedo: () => d.redo() }[e.inputType];
    if (act) { e.preventDefault(); act(); }
  });
  box.onfocus = () => { document.execCommand("defaultParagraphSeparator", false, "p"); document.execCommand("styleWithCSS", false, false); };
  box.onpaste = e => {
    e.preventDefault();
    const html = e.clipboardData.getData("text/html"), text = e.clipboardData.getData("text/plain");
    let more = html ? toBlocks(read(new DOMParser().parseFromString(html, "text/html").body, true).blocks) : [];
    if (!toValue(more)) more = toBlocks(text.replace(/\r\n?/g, "\n"));
    if (!toValue(more)) return;   // a picture, say
    box.change((blocks, from, to) => { const [next, go] = insert(blocks, from, to, more); return [next, [go, go]]; });
  };
  box.ondragstart = box.ondrop = e => e.preventDefault();
  box.onclick = e => { const a = e.target.closest("a"); if (a && (e.ctrlKey || e.metaKey)) window.open(a.href, "_blank", "noopener"); e.preventDefault(); };
  return box;
}

/* ---- the bar ---- */

const CLICKS = 250;   // ms
const NATIVE = { b: "bold", i: "italic", u: "underline", s: "strikeThrough" };

/**
 * The formatting bar. It is inside the box that is being written in, above the text, and nowhere else. ctrl: how that key is shown.
 * It never comes or goes while a button is held or a double-click may follow: what is under the pointer would move away.
 */
export class FormatBar {
  box = null; at = null; wait = null;
  constructor(d, ctrl) {
    this.d = d;
    const tool = (key, text, title, act) => { const b = el("button.tool." + key, { title, "aria-label": title.split(" (")[0], onpointerdown: e => e.preventDefault(), onclick: act }, text); return b; };
    this.kind = el("select.glass", { "aria-label": "Header", title: "Header", onchange: () => this.#do((b, x, y) => [shape(b, x, y, this.kind.value)]) }, ...[["", "Normal"], ["h1", "Header 1"], ["h2", "Header 2"], ["h3", "Header 3"], ["ul", "Bullets"], ["ol", "Numbers"]].map(([v, t]) => el("option", { value: v }, t)));
    this.marks = { b: tool("b", "B", `Bold (${ctrl}B)`, () => this.mark("b")), i: tool("i", "I", `Italic (${ctrl}I)`, () => this.mark("i")), u: tool("u", "U", `Underline (${ctrl}U)`, () => this.mark("u")), s: tool("s", "S", "Strikethrough", () => this.mark("s")) };
    this.lists = { ul: tool("ul", "\u2022 List", "Bulleted list", () => this.#do((b, x, y) => [shape(b, x, y, "ul")])), ol: tool("ol", "1. List", "Numbered list", () => this.#do((b, x, y) => [shape(b, x, y, "ol")])) };
    this.url = tool("url", "URL", `Link (${ctrl}K)`, () => this.link());
    this.root = el(".format.metal", { role: "toolbar", "aria-label": "Formatting" }, this.kind, ...Object.values(this.marks), ...Object.values(this.lists), this.url, tool("clear", "Clear formatting", "Clear formatting", () => this.#do((b, x, y) => [clear(b, x, y)])));
    this.onSelect = () => this.show();
    this.onDown = () => { clearTimeout(this.wait); this.wait = true; };
    this.onUp = () => { if (!this.wait) return; clearTimeout(this.wait); this.wait = setTimeout(() => { this.wait = null; this.settle(); }, CLICKS); };
    document.addEventListener("selectionchange", this.onSelect);
    window.addEventListener("pointerdown", this.onDown, true);
    for (const e of ["pointerup", "pointercancel"]) window.addEventListener(e, this.onUp, true);
    d.root.addEventListener("focusin", () => this.settle());
    d.root.addEventListener("focusout", () => setTimeout(() => this.settle()));
  }
  dispose() {
    clearTimeout(this.wait);
    document.removeEventListener("selectionchange", this.onSelect);
    window.removeEventListener("pointerdown", this.onDown, true);
    for (const e of ["pointerup", "pointercancel"]) window.removeEventListener(e, this.onUp, true);
  }

  /** Go to the box that has the cursor, or away. */
  settle() {
    const active = document.activeElement;
    if (this.wait || this.d.box || this.root.contains(active)) return;
    const box = active?.classList.contains("rich") ? active : null;
    if (box && this.root.nextSibling !== box) box.before(this.root); else if (!box) this.root.remove();
    this.show();
  }

  /** Show how it is where the cursor is. */
  show() {
    const active = document.activeElement;
    if (active?.classList.contains("rich")) { const it = read(active), at = chosen(active, it); if (at) { this.box = active; this.at = at; this.now = look(it.blocks, ...at); } }
    if (!this.box?.isConnected) this.box = null;
    const now = this.box ? this.now : { as: "" }, press = (b, on) => { b.classList.toggle("on", !!on); b.setAttribute("aria-pressed", String(!!on)); };
    if (document.activeElement !== this.kind) this.kind.value = now.as ?? "";
    const none = this.box && active === this.box && this.at[0].b === this.at[1].b && this.at[0].at === this.at[1].at;
    for (const [k, b] of Object.entries(this.marks)) press(b, none ? document.queryCommandState(NATIVE[k]) && !(now.as?.startsWith("h") && k === "b" && !now.b) && !(k === "u" && now.to && !now.u) : now[k]);
    for (const [k, b] of Object.entries(this.lists)) press(b, now.as === k);
    press(this.url, now.to);
  }
  #do(act) { if (this.box?.isConnected) this.box.change(act, this.at); }

  mark(key) {
    if (!this.box) return;
    const [x, y] = this.at;
    if (x.b !== y.b || x.at !== y.at) return this.#do((b, from, to) => [mark(b, from, to, key)]);
    if (document.activeElement !== this.box) { this.box.focus(); }
    document.execCommand(NATIVE[key]);   // nothing is chosen: for what is typed next
    this.show();
  }

  /** Ask where a link should lead. */
  link() {
    if (!this.box) return;
    const { d, box } = this, { blocks } = read(box), here = this.at, none = here[0].b === here[1].b && here[0].at === here[1].at, old = look(blocks, ...here).to ?? (none && linkAt(blocks, here[0]) ? look(blocks, ...linkAt(blocks, here[0])).to : null), at = none && old ? linkAt(blocks, here[0]) ?? here : here;
    const input = el("input.glass.long", { type: "text", value: old ?? "", placeholder: "https://", spellcheck: false, "aria-label": "Address" }), note = el("p.said", { role: "alert" });
    const put = address => { d.close(); box.change((b, x, y) => { if (!(x.b === y.b && x.at === y.at)) return [setLink(b, x, y, address)]; const [next, go] = insert(b, x, y, [{ runs: [{ t: address, to: address }] }]); return [next, [go, go]]; }, at); };
    const go = () => { const to = safeLink(input.value); if (to) put(to); else note.textContent = "That is no web or mail address."; };
    const back = () => { d.close(); box.focus({ preventScroll: true }); };
    input.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); go(); } };
    const word = (text, onclick) => el("button.word", { onclick }, text);
    d.show(panel("LINK", back, {}, input, note, el(".ends", {}, ...(old ? [word("REMOVE", () => put(null))] : []), word("OK", go), word("CANCEL", back))));
    input.select();
  }
}
