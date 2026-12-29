import { el } from "./dom.js";
import { panel } from "./panels.js";
import { savedMaps } from "./mapfiles.js";

/** A list of saved maps to pick from. pick(name) may throw, and what it says is shown. */
export function mapList(title, close, pick) {
  const list = el(".finds.glass", { tabIndex: -1 }), note = el("p.said", { role: "alert" });
  const day = t => new Date(t * 1000).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
  savedMaps().then(all => list.replaceChildren(...all.map(m => el("button.map", { onclick: () => { note.textContent = "Loading..."; Promise.resolve(pick(m.name)).catch(e => { note.textContent = e.message; }); } }, el("span", {}, m.name), el("span", {}, m.official ? "Official" : day(m.changed)))), ...(all.length ? [] : [el("p", {}, "No maps yet.")])), e => { note.textContent = e.message; });
  return panel(title, close, {}, list, note, el("button.word", { onclick: close }, "CANCEL"));
}
