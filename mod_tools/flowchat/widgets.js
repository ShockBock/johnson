// The boxes of an open node: text that grows, numbers with - and +, and drop-downs
import { el } from "../../game/dom.js";
import { capital, signed } from "./fallout.js";
import { whole } from "./script.js";

/** Make a text box as tall as what is in it. */
export function fit(box) {
  box.style.minHeight = box.style.height = "0";
  const h = box.scrollHeight + box.offsetHeight - box.clientHeight;
  box.style.height = "";
  box.style.minHeight = Math.max(h, box.least ?? 0) + "px";
}
/** A text box that wraps and grows. entered(): Enter was pressed; without it, Enter starts a new line. */
export function lines(text, hint, changed, { entered = null, least = 0, name = hint } = {}) {
  const box = el("textarea", { rows: 1, value: text, placeholder: hint, spellcheck: false, least, "aria-label": name });
  box.oninput = () => { fit(box); changed(box.value); };
  if (entered) box.onkeydown = e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); entered(); } };
  return box;
}
export const line = (text, hint, changed, more = {}) => el("input", { type: "text", value: text, placeholder: hint, spellcheck: false, "aria-label": more.name ?? hint, oninput: e => changed(e.target.value) });

/** A number with - and +, which keep going while held. changed(number) is also called while typing. */
export function number(value, low, high, changed, { plus = false, name = "", step = 1, title = "" } = {}) {
  const show = plus ? signed : String, within = n => Math.min(Math.max(n, low), high);
  let timer = 0;
  const box = el("input", { type: "text", inputMode: "numeric", value: show(value), "aria-label": name, oninput() { const n = whole(box.value); if (n != null) { value = within(n); changed(value); } }, onblur() { box.value = show(value); }, onkeydown(e) { const by = { ArrowUp: step, ArrowDown: -step }[e.key]; if (by) { e.preventDefault(); set(value + by); } } });
  const set = n => { value = within(n); box.value = show(value); changed(value); };
  const stop = () => clearTimeout(timer);
  const button = (text, by, what) => el("button", { tabIndex: -1, "aria-label": what, onpointerdown(e) {
    if (e.button !== 0) return;
    e.preventDefault(); stop();
    const again = () => { if (!root.isConnected) return; set(value + by); timer = setTimeout(again, 40); };
    set(value + by);
    timer = setTimeout(again, 400);
    window.addEventListener("pointerup", stop, { once: true });
  }, onpointerleave: stop }, text);
  const root = el("span.number", { title }, box, button("−", -step, "Less"), button("+", step, "More"));
  Object.assign(root, { box, set, show: n => { value = within(n); if (document.activeElement !== box) box.value = show(value); } });
  return root;
}
/** A small box for a whole number, which may be left blank: changed(null). */
export function limit(value, changed, name) {
  const box = el("input.limit", { type: "text", inputMode: "numeric", value: value ?? "", "aria-label": name, oninput() {
    const n = whole(box.value), bad = n == null && !["", "-", "+"].includes(box.value.trim());
    box.classList.toggle("bad", bad);
    if (!bad) changed(n);
  } });
  return box;
}
/** A drop-down of names. none: what it says when nothing is chosen, which is "". */
export function choice(app, names, none, active, changed, name) {
  const all = ["", ...names], say = n => n ? capital(n) : none;
  // Wide enough for the longest of them, so that nothing jumps when another is chosen
  const text = el("span", {}, say(active)), root = el("button.choice", { "aria-label": name, "aria-haspopup": "menu", onclick() { app.menu(root, all.map(n => [say(n), () => { if (n !== active) { active = n; text.textContent = say(n); changed(n); } }]), all.indexOf(active)); } }, el("span.names", {}, text, ...all.map(n => el("i", { "aria-hidden": "true" }, say(n)))), "▾");
  Object.defineProperty(root, "active", { get: () => active });
  return root;
}
/** A box to tick, with a word beside it. */
export const tick = (text, checked, changed, title = "") => { const box = el("input", { type: "checkbox", checked, onchange: () => changed(box.checked) }); return Object.assign(el("label.tick", { title }, box, text), { box }); };
