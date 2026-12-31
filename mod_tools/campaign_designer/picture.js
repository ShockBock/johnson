import { el } from "../../game/dom.js";
import { grabbable } from "./form.js";
import { saveImage, imageAt } from "./files.js";

export const KINDS = "image/png, image/jpeg, image/gif, image/webp, image/avif, image/bmp";
const STEP = 0.005, clamp = v => Math.round(Math.max(0, Math.min(1, v)) * 1e4) / 1e4;
const spot = (e, { x, y }) => { e.style.left = clamp(x ?? 0.5) * 100 + "%"; e.style.top = clamp(y ?? 0.5) * 100 + "%"; };
const known = (e, at) => { e.dataset.at = at; return e; };

/** Keep a file and hand on its name, unless another campaign is open by then. */
async function use(d, file, note, set) {
  const { name } = d;
  note.textContent = "Adding...";
  try {
    try { (await createImageBitmap(file)).close(); } catch { throw new Error("This is no picture that can be shown."); }
    const image = await saveImage(file);
    if (d.name === name) { set(image); d.say("Image added."); }
  } catch (e) { note.textContent = e.message; }
}

/**
 * A picture that can be added, changed and removed, with marks on it.
 *   slot: a name for this place in the campaign      image: its file, if there is one      set(image): a new one, or undefined for none
 *   marks: [{at: key for the focus, what: element and classes, inside: elements, title, place(): {x, y}, open(), move(to, typing), off()}]. A place goes from 0 to 1, so that it holds for a picture of any size
 *   add(place, mark, gone): somebody clicked the picture where nothing is. mark: what shows the place until gone() is called
 *   below: elements between the picture and its buttons
 */
export function picture(d, { slot, image, alt, set, marks = [], add = null, hint = "", below = [], removed = "Image removed." }) {
  const note = el("p.said", { role: "alert" }), file = el("input", { type: "file", accept: KINDS, hidden: true, onchange: () => { if (file.files[0]) use(d, file.files[0], note, set); } });
  const drop = { ondragover: e => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }, ondrop: e => { const f = e.dataTransfer.files[0]; if (f) { e.preventDefault(); use(d, f, note, set); } } };
  const pick = known(el("button.add", { onclick: () => file.click() }, image ? "Change image" : "+ Add image"), slot + "|add");
  if (!image) return el(".world.none", drop, el("p.prompt", {}, "Add an image, or drop one here."), file, pick, note, ...below);

  // The same picture is kept from one drawing to the next, or it would flicker
  let kept = d.pictures.get(slot);
  if (kept?.image !== image) {
    const img = el("img", { src: imageAt(image), alt, draggable: false });
    d.pictures.set(slot, kept = { image, img });
    img.onerror = () => { d.pictures.delete(slot); img.replaceWith(el("p.gone", {}, "The image is missing.")); };
  }
  const map = el(".map" + (add ? "" : ".still"), {}, kept.img);
  for (const m of marks) map.append(marked(map, m));
  if (add) {
    let shutting = false;   // a click beside an open list only closes it
    map.addEventListener("pointerdown", () => { shutting = !!d.popup; });
    map.addEventListener("click", e => {
      if (shutting || e.target.closest("[data-mark]") || !d.pictures.has(slot)) return;
      const r = map.getBoundingClientRect(), at = { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) }, mark = el("div.circle.new", {}, el("i", {}));
      spot(mark, at);
      map.append(mark);
      add(at, mark, () => mark.remove());
    });
  }
  const none = known(el("button.add", { onclick: () => { set(undefined); d.say(removed); } }, "Remove image"), slot + "|none");
  return el(".world", drop, ...(hint ? [el("p.prompt", {}, hint)] : []), map, ...below, el(".more", {}, file, pick, none), note);
}

/** Something on the picture that can be clicked, dragged, and moved with the arrow keys. */
function marked(map, m) {
  const nudge = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }, here = () => { const p = m.place(); return { x: p.x ?? 0.5, y: p.y ?? 0.5 }; };
  const mark = known(grabbable(m.what, {
    title: m.title, onclick: m.open,
    onkeydown: e => {
      const by = nudge[e.key];
      if (by) { e.preventDefault(); const p = here(), to = { x: clamp(p.x + by[0] * STEP), y: clamp(p.y + by[1] * STEP) }; spot(mark, to); m.move(to, true); }
      if (e.key === "Delete") { e.preventDefault(); m.off(); }
    }
  }, ...m.inside), m.at);
  mark.dataset.mark = "";
  spot(mark, here());
  mark.addEventListener("pointerdown", e => {
    if (e.button !== 0 || !e.isPrimary) return;
    const from = [e.clientX, e.clientY], p = here(), r = map.getBoundingClientRect();
    let to = null;
    mark.setPointerCapture(e.pointerId);   // at once: a quick move leaves a small mark behind
    const move = e => {
      const dx = e.clientX - from[0], dy = e.clientY - from[1];
      if (!to && Math.hypot(dx, dy) < 5) return;
      if (!to) mark.classList.add("moving");
      spot(mark, to = { x: clamp(p.x + dx / r.width), y: clamp(p.y + dy / r.height) });
    };
    const end = e => {
      mark.removeEventListener("pointermove", move); mark.removeEventListener("pointerup", end); mark.removeEventListener("pointercancel", end);
      if (!to) return;
      mark.classList.remove("moving");
      mark.addEventListener("click", e => { e.stopImmediatePropagation(); e.stopPropagation(); }, { capture: true, once: true });   // letting go is no click
      if (e.type === "pointerup") setTimeout(() => m.move(to, false)); else spot(mark, p);
    };
    mark.addEventListener("pointermove", move); mark.addEventListener("pointerup", end); mark.addEventListener("pointercancel", end);
  });
  return mark;
}

/** A picture in a card. If the field has pins, they are the rows of another field, each a place for one of the area's locations. */
export function imageField(d, id, path, row, f) {
  const slot = [id, ...path].join("|"), set = v => d.edit(id, path, v);
  if (!f.pins) return picture(d, { slot, image: row[f.key], alt: f.label, set });
  const at = [...path.slice(0, -1), f.pins], pins = row[f.pins] ?? [], { area } = d.look(id), write = v => d.edit(id, at, v.length ? v : undefined), all = () => d.valueAt(id, at) ?? [];
  const marks = pins.map((p, i) => ({
    at: `${slot}|pin|${i}`, what: "div.pin", title: "Click to open, drag to move", inside: [el("i", {}, String(i + 1)), el("span", {}, p.location ? d.look(p.location)?.name || "Unnamed" : "")],
    place: () => all()[i], open: () => { if (p.location) d.open(p.location); }, move: (to, typing) => d.edit(id, [...at, i], { ...all()[i], ...to }, typing), off: () => write(all().filter((_, k) => k !== i))
  }));
  const add = (place, mark, gone) => {
    const put = location => { d.focusNext = `${slot}|pin|${all().length}`; write([...all(), { location, ...place }]); }, taken = new Set(pins.map(p => p.location));
    const free = d.state.cards.filter(c => c.type === "location" && c.area === area && !taken.has(c.id));
    d.choose(mark, "Name of the location", words => free.filter(c => c.name.toLowerCase().includes(words)).map(c => ({ name: c.name || "Unnamed", note: "no pin yet", act: () => put(c.id) })),
      [{ name: text => "+ New location" + (text ? ": " + text : ""), act: text => put(d.make("location", { name: text || "New location", area })) }], gone);
  };
  return picture(d, { slot, image: row[f.key], alt: f.label, set, marks, add, hint: "Click the map to place a location.", removed: "Image removed. The pins keep their places." });
}
