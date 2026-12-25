import { mad, dot, sub, lerp, clamp } from "./math.js";

// Classic Fallout's trimetric projection (falloutmods wiki, "Generating images in 3ds Max"): orthographic,
// asin(cos 30 / 2) = 25.66 degrees down, turned 30 degrees. On screen a step east is 48:12 up-right and a step
// south is 32:24 down-right, the proportions of Fallout's floor tiles.
export const TURN = Math.PI / 6;
export const TILT = Math.asin(Math.cos(Math.PI / 6) / 2);
const st = Math.sin(TILT), ct = Math.cos(TILT), sa = Math.sin(TURN), ca = Math.cos(TURN);

const DEPTH = 300;   // half the depth range, in metres
export const ZOOM_MIN = 9, ZOOM_MAX = 170;

export class Camera {
  fwd = [sa * ct, ca * ct, -st];
  right = [ca, -sa, 0];
  up = [sa * st, ca * st, ct];
  focus = [0, 0, 0];      // ground point in the middle of the screen
  zoom = 52;              // pixels per metre, eased towards zoomGoal
  zoomGoal = 52;
  width = 1; height = 1;  // CSS pixels

  wheel(delta) { this.zoomGoal = clamp(this.zoomGoal * Math.exp(-delta * 0.0014), ZOOM_MIN, ZOOM_MAX); }

  update(dt) { this.zoom = lerp(this.zoom, this.zoomGoal, 1 - Math.exp(-14 * dt)); }

  /** Column-major view-projection matrix. */
  matrix() {
    const sx = 2 * this.zoom / this.width, sy = 2 * this.zoom / this.height, sz = 1 / DEPTH;
    const { right: r, up: u, fwd: f, focus: o } = this;
    return new Float32Array([
      r[0] * sx, u[0] * sy, f[0] * sz, 0,
      r[1] * sx, u[1] * sy, f[1] * sz, 0,
      r[2] * sx, u[2] * sy, f[2] * sz, 0,
      -dot(o, r) * sx, -dot(o, u) * sy, -dot(o, f) * sz, 1]);
  }

  /** What a step across, up and into the picture, each from -1 to 1, is in the world. */
  spans() { return [mad([0, 0, 0], this.right, this.width / 2 / this.zoom), mad([0, 0, 0], this.up, this.height / 2 / this.zoom), mad([0, 0, 0], this.fwd, DEPTH)]; }

  /** World ray under a screen point. */
  ray(px, py) {
    const x = (px - this.width / 2) / this.zoom, y = (this.height / 2 - py) / this.zoom;
    const o = mad(mad(this.focus, this.right, x), this.up, y);
    return { o: mad(o, this.fwd, -DEPTH), d: this.fwd };
  }

  /** Ground point (at height z) under a screen point. */
  ground(px, py, z = 0) {
    const { o, d } = this.ray(px, py);
    return mad(o, d, (z - o[2]) / d[2]);
  }

  /** Screen point of a world position. */
  project(p) {
    const q = sub(p, this.focus);
    return [this.width / 2 + dot(q, this.right) * this.zoom, this.height / 2 - dot(q, this.up) * this.zoom];
  }

  /** Move the focus by a screen-space drag. */
  pan(dx, dy) {
    const a = this.ground(0, 0), b = this.ground(dx, dy);
    return [a[0] - b[0], a[1] - b[1], 0];
  }

  /** Radius of ground, in metres, that covers the whole screen. */
  reach() { return Math.hypot(this.width / 2, this.height / 2 / st) / this.zoom; }
}
