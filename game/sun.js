import { clamp, lerp, smooth } from "../engine/math.js";

const LATITUDE = 36 * Math.PI / 180;   // southern California's. The day is that of an equinox: up at 6, down at 18

/** The sun at an hour of the day (0-24): {dir: towards it, strength: how dark its shadows are, tint: the light's color}. East is x, north y. */
export function sunAt(hour) {
  const a = (hour - 12) * Math.PI / 12;
  const dir = [-Math.sin(a), -Math.cos(a) * Math.sin(LATITUDE), Math.cos(a) * Math.cos(LATITUDE)], high = dir[2];
  const blend = (a, b, t) => a.map((v, i) => lerp(v, b[i], smooth(t)));
  const NIGHT = [0.36, 0.42, 0.58], LOW = [1, 0.84, 0.68], DAY = [1, 1, 1];
  return { dir, strength: 0.5 * smooth(high / 0.12), tint: high < 0.08 ? blend(NIGHT, LOW, (high + 0.2) / 0.28) : blend(LOW, DAY, (high - 0.08) / 0.3) };
}

/** The light underground, the same at any hour: lamps overhead. Those for tiles are set to look as in the renders of the vault set in Blender (assets/source/caves_preview_close.png). */
export const LAMPS = {
  dir: [-0.22, -0.3, 0.928], strength: 0.35, tint: [1.35, 1.3, 1.2],
  lamps: { fill: [0.12, 0.17, 0.17], key: [1.3, 1.21, 1.15], from: [-0.656, -0.349, 0.669] }
};

export const HOUR = 3600e3, DAY = 24 * HOUR;
/** When a new game starts, in milliseconds of universal time: 9 AM on Saturday, June 28, 2132. */
export const START = Date.UTC(2132, 5, 28, 9);
/** The hour of the day (0-24) at a time in milliseconds. */
export const hourOf = time => ((time % DAY + DAY) % DAY) / HOUR;
/** The same day at another hour. */
export const atHour = (time, hour) => Math.floor(time / DAY) * DAY + hour * HOUR;
/** The same hour on another day, given as "2132-06-28". Unchanged if that is no date. */
export const onDay = (time, day) => { const d = Date.parse(day + "T00:00:00Z"); return Number.isNaN(d) ? time : d + hourOf(time) * HOUR; };
/** "2132-06-28" */
export const dayOf = time => new Date(time).toISOString().slice(0, 10);
export const weekday = time => new Date(time).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });

/** "9:05 AM" */
export function clockText(hour) {
  const m = Math.floor(clamp(hour, 0, 24) * 60 + 1e-6) % 1440, h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
