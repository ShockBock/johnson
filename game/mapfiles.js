// Saved maps and prefabs, by way of the local server (serve.py and mapfiles.py)
import { ask } from "./fallout2.js";
import { readMap, writeMap } from "./maps.js";

const at = (kind, name) => kind + "/" + encodeURIComponent(name);
/** [{name, changed, official: does it come with the game}], the latest first. kind: "maps" or "prefabs". */
export const savedMaps = (kind = "maps") => ask(kind);
/** {map, lost}, see readMap(). Throws with the reason if it can't be read. */
export const loadMap = async (name, kind = "maps") => readMap(name, await ask(at(kind, name)));
/** Save a map under a name. Resolves to false if there is one by that name already and replace isn't set. */
export const saveMap = async (name, map, replace = false, kind = "maps") => (await ask(at(kind, name) + (replace ? "?replace" : ""), { method: "POST", body: writeMap(map) })).saved;

// A copy of the map that is being worked on, in case the game ends before it is saved. The file stays, but says so when there is nothing left to save
const COPY = "autosave/map?replace";
export const autosave = map => ask(COPY, { method: "POST", body: `{ "name": ${JSON.stringify(map.name)}, ` + writeMap(map).slice(1) });
export const dropAutosave = () => ask(COPY, { method: "POST", body: '{"format": "johnson-map", "done": true}' });
/** The map that was never saved, or null. */
export async function lostMap() {
  if (!(await ask("autosave")).length) return null;
  const data = await ask("autosave/map");
  return data.done ? null : readMap(typeof data.name === "string" ? data.name : null, data).map;
}
