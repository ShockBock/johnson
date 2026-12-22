/** Make an element: el("button.big", {onclick, title}, ...children). */
export function el(what, props = {}, ...children) {
  const [tag, ...classes] = what.split("."), e = document.createElement(tag || "div");
  if (classes.length) e.className = classes.join(" ");
  for (const [k, v] of Object.entries(props)) {
    if (k === "style") Object.assign(e.style, v);
    else if (k.startsWith("aria") || k === "role") e.setAttribute(k, v);
    else e[k] = v;
  }
  if (tag === "button") e.type = "button";
  e.append(...children);
  return e;
}

/** An element placed on a 640 x 480 (or other fixed) design, in its pixels. */
export const at = (x, y, w, h) => ({ left: x + "px", top: y + "px", width: w == null ? "" : w + "px", height: h == null ? "" : h + "px" });
