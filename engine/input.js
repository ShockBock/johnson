const MAC = /^Mac/.test(globalThis.navigator?.platform ?? "");

/** Mouse and keyboard state. Clicks and key presses arrive through the callbacks in `on`. */
export class Input {
  x = 0; y = 0;
  inside = false;
  held = new Set();      // KeyboardEvent.code
  buttons = new Set();   // 0 left, 1 middle, 2 right
  on = {};
  #last = { t: -1e9, x: 0, y: 0 };

  constructor(canvas, { doubleMs = 320 } = {}) {
    const track = e => { this.x = e.clientX; this.y = e.clientY; this.inside = true; };
    canvas.addEventListener("pointermove", e => {
      if (this.buttons.has(1)) this.on.drag?.(e.clientX - this.x, e.clientY - this.y);
      track(e);
    });
    canvas.addEventListener("pointerleave", () => { this.inside = false; });
    // mousedown, not pointerdown: pressing a second button while one is held fires no second pointerdown
    canvas.addEventListener("pointerdown", e => canvas.setPointerCapture(e.pointerId));
    canvas.addEventListener("mousedown", e => {
      e.preventDefault();
      track(e);
      const button = MAC && e.ctrlKey && e.button === 0 ? 2 : e.button;   // Ctrl+click is a Mac's right click
      this.buttons.add(button);
      if (button === 0) {
        const l = this.#last, now = performance.now();
        const double = now - l.t < doubleMs && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 14;
        this.#last = { t: double ? -1e9 : now, x: e.clientX, y: e.clientY };
        this.on.click?.(e.clientX, e.clientY, double);
      }
      if (button === 2) this.on.right?.();
    });
    window.addEventListener("mouseup", e => { this.buttons.delete(e.button); if (MAC && e.button === 0) this.buttons.delete(2); });
    canvas.addEventListener("contextmenu", e => e.preventDefault());
    canvas.addEventListener("wheel", e => {
      e.preventDefault();
      this.on.wheel?.(e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1));
    }, { passive: false });
    window.addEventListener("keydown", e => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input")) return;
      if (["Space", "Home", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.on.key?.(e.code, e); else this.on.repeat?.(e.code, e);
      this.held.add(e.code);
    });
    window.addEventListener("keyup", e => this.held.delete(e.code));
    window.addEventListener("blur", () => { this.held.clear(); this.buttons.clear(); });
  }
}
