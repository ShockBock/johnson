import { STOREY, SLAB, rayBox } from "../engine/world.js";
import { THICK, TRIM } from "../engine/walls.js";
import { approach, clamp } from "../engine/math.js";

const WALLS = THICK + TRIM;     // that stand around the floors
const FADE = 5, AROUND = 2.2;   // how fast storeys come and go, by the second, and how far around the player the view is kept free, in metres
const RING = [[0, 0], ...Array.from({ length: 8 }, (_, k) => [Math.cos(k * Math.PI / 4) * AROUND, Math.sin(k * Math.PI / 4) * AROUND])];

/** Which upper storeys are to be seen. Those above the player are not, nor those of other buildings that would be in front of the player. */
export class Cutaway {
  level = 0;               // the storey the player is on
  #parts = []; #share;

  /** buildings: {x0, y0, x1, y1, storeys}[], where every storey above the ground is a block of its own (see Storey.block). */
  constructor(world, buildings) {
    this.world = world;
    for (const b of buildings) for (let k = 1; k < b.storeys; k++) {
      const s = world.storeys[k], part = { building: b, storey: k, block: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, z0: k * STOREY - SLAB, z1: (k + 1) * STOREY };
      for (let j = b.y0; j < b.y1; j++) for (let i = b.x0; i < b.x1; i++) if (s.floored[world.cell(i, j)]) {
        part.block = s.block[world.cell(i, j)];
        part.x0 = Math.min(part.x0, i - WALLS); part.y0 = Math.min(part.y0, j - WALLS); part.x1 = Math.max(part.x1, i + 1 + WALLS); part.y1 = Math.max(part.y1, j + 1 + WALLS);
      }
      this.#parts.push(part);
    }
    this.#share = new Float32Array(1 + this.#parts.reduce((most, p) => Math.max(most, p.block), 0)).fill(1);
    this.list = new Uint8Array(this.#share.length).fill(255);   // for the renderer
  }

  /** The blocks to hide for a player at a point, seen along a line of sight. */
  hidden(pos, fwd) {
    const { world } = this, out = new Set(), level = this.level = clamp(Math.floor(pos[2] / STOREY + 0.5), 0, world.storeys.length - 1), back = fwd.map(v => -v);
    const far = (world.storeys.length * STOREY + 1) / back[2];
    for (const p of this.#parts) {
      const inside = pos[0] >= p.x0 && pos[0] < p.x1 && pos[1] >= p.y0 && pos[1] < p.y1;
      if (inside ? p.storey > level : RING.some(([a, b]) => [0.1, 1.7].some(h => rayBox([pos[0] + a, pos[1] + b, pos[2] + h], back, p, far)))) out.add(p.block);
      else if (p.storey > 1 && out.has(p.block - 1)) out.add(p.block);   // nothing hangs in the air
    }
    return out;
  }

  /** pos: where the player is, or null to show everything. */
  update(dt, pos, fwd) {
    const hide = pos ? this.hidden(pos, fwd) : null;
    for (let n = 1; n < this.#share.length; n++) {
      this.#share[n] = approach(this.#share[n], hide?.has(n) ? 0 : 1, dt * FADE);
      this.list[n] = Math.round(this.#share[n] * 255);
    }
  }

  /** Is a block to be seen, or coming into view? */
  shows(block) { return !block || this.#share[block] > 0.5; }
}
