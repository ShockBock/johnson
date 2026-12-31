// The square picture of a character. The whole image is kept, with the square to show of it, so that it can be cropped anew at any time
import { el } from "../../game/dom.js";
import { panel } from "../../game/panels.js";
import { saveImage, imageAt } from "./files.js";
import { KINDS } from "./picture.js";

const LEAST = 0.05, STEP = 0.01, button = (text, onclick) => el("button.word", { onclick }, text), within = (v, most) => Math.max(0, Math.min(most, v)), fine = v => Math.round(v * 1e5) / 1e5;

/** The largest square in the middle of a picture of that size: {x, y, side}, in its own pixels. */
export const middle = (W, H) => { const side = Math.min(W, H); return { x: (W - side) / 2, y: (H - side) / 2, side }; };
/** Move a square, but not off the picture. */
export const moved = ({ side }, x, y, W, H) => ({ x: within(x, W - side), y: within(y, H - side), side });
/** Drag a corner of a square to a place, while the opposite one stays. right, down: which corner it is. */
export function resized({ x, y, side }, right, down, px, py, W, H) {
  const fx = right ? x : x + side, fy = down ? y : y + side, room = Math.min(right ? W - fx : fx, down ? H - fy : fy), want = Math.max(right ? px - fx : fx - px, down ? py - fy : fy - py);
  const now = Math.min(room, Math.max(Math.min(W, H) * LEAST, want));
  return { x: right ? fx : fx - now, y: down ? fy : fy - now, side: now };
}
/** As it is written down: in parts of the width and height. */
export const toCrop = ({ x, y, side }, W, H) => ({ x: fine(x / W), y: fine(y / H), w: fine(side / W), h: fine(side / H) });
export const fromCrop = ({ x, y, w }, W, H) => { const side = Math.min(w * W, W, H); return moved({ side }, x * W, y * H, W, H); };

/** The portrait of a character, to click on, or to drop an image on. */
export function portrait(d, card) {
  const now = card.portrait, slot = card.id + "|portrait", set = v => d.edit(card.id, ["portrait"], v);
  const back = () => { d.close(); d.root.querySelector(`[data-at="${slot}"]`)?.focus({ preventScroll: true }); };
  const file = el("input", { type: "file", accept: KINDS, hidden: true, onchange: () => { if (file.files[0]) open(file.files[0]); file.value = ""; } });
  const open = async from => {
    try { (await createImageBitmap(from)).close(); } catch { return d.say("This is no picture that can be shown."); }
    crop(d, { from, back, set, other: () => file.click() });
  };
  const thumb = el("button.portrait" + (now ? "" : ".none"), {
    title: now ? "Crop, change or remove" : "", "aria-label": now ? "Portrait" : "Add a portrait", onclick: () => now ? crop(d, { now, back, set, other: () => file.click() }) : file.click(),
    ondragover: e => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }, ondrop: e => { const f = e.dataTransfer.files[0]; if (f) { e.preventDefault(); open(f); } }
  }, now ? shown(d, slot, now) : "+ Add image");
  thumb.dataset.at = slot;
  return el(".face", {}, thumb, file);
}
/** The same picture is kept from one drawing to the next, or it would flicker. */
function shown(d, slot, { image, x, y, w, h }) {
  let kept = d.pictures.get(slot);
  if (kept?.image !== image) {
    const img = el("img", { src: imageAt(image), alt: "", draggable: false });
    d.pictures.set(slot, kept = { image, img });
    img.onerror = () => { d.pictures.delete(slot); img.replaceWith("Image missing"); };
  }
  Object.assign(kept.img.style, { width: 100 / w + "%", height: 100 / h + "%", left: -100 * x / w + "%", top: -100 * y / h + "%" });
  return kept.img;
}

/** The window to crop in. from: a new file, or now: the portrait there is. Nothing is kept until it is saved. */
function crop(d, { from, now, back, set, other }) {
  const { name } = d, address = from ? URL.createObjectURL(from) : imageAt(now.image), note = el("p.said", { role: "alert" });
  let at = null, W = 0, H = 0, busy = false;
  const square = el(".square", { tabIndex: 0, role: "group", "aria-label": "What to show. Arrow keys move it, + and - resize it" }, ...["nw", "ne", "sw", "se"].map(c => { const h = el("i." + c, {}); h.dataset.corner = c; return h; }));
  const img = el("img", { alt: "", draggable: false }), stage = el(".stage", { hidden: true }, img, square);
  const put = next => { at = next; const c = toCrop(at, W, H); Object.assign(square.style, { left: c.x * 100 + "%", top: c.y * 100 + "%", width: c.w * 100 + "%", height: c.h * 100 + "%" }); };
  const done = () => { if (from) URL.revokeObjectURL(address); back(); };
  const save = async () => {
    if (!at || busy) return;
    busy = true;
    note.textContent = "Saving...";
    try {
      const image = from ? await saveImage(from) : now.image;
      if (d.name === name && d.box === box) { set({ image, ...toCrop(at, W, H) }); done(); }
    } catch (e) { note.textContent = e.message; } finally { busy = false; }
  };
  img.onload = () => { [W, H] = [img.naturalWidth, img.naturalHeight]; stage.hidden = false; put(now ? fromCrop(now, W, H) : middle(W, H)); square.focus({ preventScroll: true }); };
  img.onerror = () => { note.textContent = "The image is missing."; };
  square.onkeydown = e => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], step = Math.min(W, H) * STEP, size = { "+": 1, "=": 1, "-": -1 }[e.key];
    if (by) { e.preventDefault(); put(moved(at, at.x + by[0] * step, at.y + by[1] * step, W, H)); }
    if (size && !e.ctrlKey && !e.metaKey) { e.preventDefault(); const side = Math.max(Math.min(W, H) * LEAST, Math.min(W, H, at.side + 2 * size * step)), less = (at.side - side) / 2; put(moved({ side }, at.x + less, at.y + less, W, H)); }
    if (e.key === "Enter") { e.preventDefault(); save(); }
  };
  stage.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary || !at) return;
    e.preventDefault();
    square.focus({ preventScroll: true });
    const r = img.getBoundingClientRect(), place = e => [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H], corner = e.target.dataset.corner, [px, py] = place(e);
    if (!corner && !square.contains(e.target)) put(moved(at, px - at.side / 2, py - at.side / 2, W, H));      // beside it: bring it here
    const start = at, move = e => { const [x, y] = place(e); put(corner ? resized(start, corner[1] === "e", corner[0] === "s", x, y, W, H) : moved(start, start.x + x - px, start.y + y - py, W, H)); };
    const end = () => { stage.removeEventListener("pointermove", move); stage.removeEventListener("pointerup", end); stage.removeEventListener("pointercancel", end); let_go(); };
    stage.setPointerCapture(e.pointerId);
    stage.addEventListener("pointermove", move); stage.addEventListener("pointerup", end); stage.addEventListener("pointercancel", end);
  };
  // Letting go beside the window is no click there, which would close it
  const let_go = () => { const stop = e => { e.stopPropagation(); e.preventDefault(); }; window.addEventListener("click", stop, { capture: true, once: true }); setTimeout(() => window.removeEventListener("click", stop, true)); };
  const box = panel("CROP IMAGE", done, {}, stage, note, el(".ends", {}, button("OTHER IMAGE", other), ...(now ? [button("REMOVE", () => { set(undefined); done(); })] : []), button("SAVE", save), button("CANCEL", done)));
  d.show(box);
  img.src = address;
}
