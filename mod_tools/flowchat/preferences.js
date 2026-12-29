// The user's own settings: colors of sockets and wires, the dash length of wires with more than one, the name Test-run uses for <PC>, and the dialogue opened last. Kept by the browser, not in the dialogue.

const KEY = "johnson-flowchat";
export const KINDS = [["default", "Default"], ["dumb", "Dumb"], ["female", "Female"], ["male", "Male"], ["success", "Skill success"], ["failure", "Skill failure"]];
export const COLORS = { default: "#a0a0a0", dumb: "#b07a45", female: "#ff7fc8", male: "#4aa3ff", success: "#63c763", failure: "#e05252" };
export const DASH = 9, SHORTEST = 2, LONGEST = 60;
export const HEX = /^#[0-9a-f]{6}$/;

/** As they are now. Change with set(). */
export const prefs = { colors: { ...COLORS }, dash: DASH, pc: "Player", last: null, floatZoom: 100 };
try {   // anything missing or unreadable keeps its default, and storage may be turned off
  const saved = JSON.parse(localStorage.getItem(KEY)) ?? {};
  for (const k in COLORS) if (HEX.test(saved.colors?.[k])) prefs.colors[k] = saved.colors[k];
  if (Number.isInteger(saved.dash)) prefs.dash = Math.min(Math.max(saved.dash, SHORTEST), LONGEST);
  for (const k of ["pc", "last"]) if (typeof saved[k] === "string") prefs[k] = saved[k];
  if (saved.floatZoom >= 50 && saved.floatZoom <= 200) prefs.floatZoom = saved.floatZoom;
} catch { /* the defaults, then */ }
export function set(values) {
  Object.assign(prefs, values);
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* only for now, then */ }
}
