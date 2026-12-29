import { el } from "../../game/dom.js";
import { areasOf } from "./campaign.js";
import { CIRCLES } from "./schema.js";
import { link, openAreas } from "./form.js";
import { picture } from "./picture.js";

/** The world map: a picture, and a green circle for each area that has been put on it. */
export function worldPage(d) {
  const { map } = d.state.info, areas = areasOf(d.state), placed = areas.filter(a => a.at), free = openAreas(d.state).filter(a => !a.at);
  const off = a => { d.edit(a.id, ["at"], undefined); d.say(`${a.name || "Area"} is off the map. It still has its tab.`); };
  const marks = placed.map(a => ({
    at: "spot|" + a.id, what: "div.circle" + (a.at.size ? "." + a.at.size : "") + (a.archived ? ".archived" : ""), title: "Click to open, drag to move", inside: [el("i", {}), el("span", {}, a.name || "Unnamed")],
    place: () => d.valueAt(a.id, ["at"]), open: () => d.open(a.id), move: (to, typing) => d.edit(a.id, ["at"], { ...d.valueAt(a.id, ["at"]), ...to }, typing), off: () => off(a)
  }));
  const add = (at, mark, gone) => d.choose(mark, "Name of the area", words => free.filter(a => a.name.toLowerCase().includes(words)).map(a => ({ name: a.name || "Unnamed", note: "not on the map yet", act: () => { d.focusNext = "spot|" + a.id; d.edit(a.id, ["at"], at); } })),
    [{ name: text => "+ New area" + (text ? ": " + text : ""), act: text => { d.focusNext = "spot|" + d.make("area", { name: text || "New area", at }); } }], gone);
  const chip = a => {
    const no = el("button.no", { title: "Take off the map", "aria-label": `Take ${a.name} off the map`, onclick: () => off(a) }, "\u00d7"); no.dataset.at = "off|" + a.id;
    const size = el("select", { title: "Size of the circle", "aria-label": `Size of the circle of ${a.name}`, onchange: () => d.edit(a.id, ["at", "size"], size.value === CIRCLES[0] ? undefined : size.value) }, ...CIRCLES.map(c => el("option", { value: c }, c[0].toUpperCase() + c.slice(1))));
    size.value = a.at.size ?? CIRCLES[0]; size.dataset.at = "size|" + a.id;
    return el("span.chip", {}, link(d, a.id), size, no);
  };
  return picture(d, { slot: "world", image: map, alt: "World map", set: v => d.edit(null, ["map"], v), marks, add, hint: "Click the map to place an area.", removed: "Image removed. The areas keep their places.",
    below: map && placed.length ? [el(".uses", {}, el("span.label", {}, "On the map"), ...placed.map(chip))] : [] });
}
