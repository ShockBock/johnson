// Dragging an item up or down in a list. The others make way as it moves. Escape puts it back.

const EDGE = 40, SPEED = 14, START = 5;   // pixels from the edge of the view that scroll it, how far each time, and how far to drag before it counts

/** The drag in progress, if any: {cancel()}. */
export let dragging = null;

/**
 * Let a handle drag its item among the others in its parent.
 * drop(place) is called once, if it ended up elsewhere. click() if it wasn't dragged at all.
 * view: what is scrolled when the pointer nears its edge: {rect(), by(pixels)}.
 */
export function reorder(handle, item, view, drop, click = null) {
  handle.addEventListener("pointerdown", e => {
    if (e.button !== 0 || dragging) return;
    e.preventDefault(); e.stopPropagation();
    const list = item.parentElement, place = () => [...list.children].indexOf(item), from = place();
    let y = e.clientY, moved = false, timer = 0;
    const settle = () => {
      const others = [...list.children].filter(c => c !== item);
      let to = others.findIndex(c => { const r = c.getBoundingClientRect(); return r.height && y < r.top + r.height / 2; });   // hidden ones (search) are skipped over
      put(to < 0 ? others.length : to);
    };
    // The others are moved around the item, as taking it out of the page would lose its focus
    const put = to => {
      while (place() > to) item.after(item.previousElementSibling);
      while (place() < to) item.before(item.nextElementSibling);
    };
    const tick = () => {
      const { top, bottom } = view.rect(), by = y < top + EDGE ? -SPEED : y > bottom - EDGE ? SPEED : 0;
      if (by) { view.by(by); settle(); }
    };
    const move = e => {
      if (!moved && Math.abs(e.clientY - y) < START) return;
      y = e.clientY;
      if (!moved) { moved = true; item.classList.add("moving"); timer = setInterval(tick, 30); }
      settle();
    };
    const end = () => {
      clearInterval(timer);
      item.classList.remove("moving");
      dragging = null;
      for (const [name, act] of listeners) window.removeEventListener(name, act, true);
    };
    const up = e => { if (e.button !== 0) return; end(); if (!moved) click?.(); else if (place() !== from) drop(place()); };
    const cancel = () => { end(); put(from); };
    const listeners = [["pointermove", move], ["pointerup", up], ["pointercancel", cancel]];
    for (const [name, act] of listeners) window.addEventListener(name, act, true);
    dragging = { cancel };
  });
}
