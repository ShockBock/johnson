// Dialogues, by way of the local server (serve.py and mapfiles.py)
import { ask } from "../../game/fallout2.js";
import { STARTERS } from "./context.js";

export const NAME = /^[A-Za-z0-9]([A-Za-z0-9 _-]{0,58}[A-Za-z0-9_-])?$/;   // of a file, as in mapfiles.py
const at = (kind, name) => kind + "/" + encodeURIComponent(name);
/** The text of a file, or null if there is none by that name. */
async function text(kind, name) {
  let reply;
  try { reply = await fetch("api/" + at(kind, name)); } catch { throw new Error("The game's server has stopped. Start the game again."); }
  if (reply.ok) return reply.text();
  if ((reply.headers.get("Content-Type") ?? "").includes("json")) { if (reply.status === 404) return null; throw new Error((await reply.json()).problem); }
  throw new Error("Exit game on the title page, then start it again.");
}
/** The path of a dialogue or folder is its name behind those of the folders it is in: "Vault 30/Lower level/hopkins". */
export const folderOf = path => path.slice(0, Math.max(0, path.lastIndexOf("/"))), baseOf = path => path.slice(path.lastIndexOf("/") + 1), inFolder = (folder, name) => folder ? folder + "/" + name : name;
/** [{name: its path, changed}], the latest first. */
export const savedDialogues = () => ask("dialogues");
export const loadDialogue = name => text("dialogues", name);
/** Save the text of a dialogue under a name. Resolves to false if there is one by that name already and replace isn't set. */
export const saveDialogue = async (name, body, replace = false) => (await ask(at("dialogues", name) + (replace ? "?replace" : ""), { method: "POST", body })).saved;

const post = async (what, body) => (await ask(what, { method: "POST", body })).saved;
/** The paths of all folders. */
export const dialogueFolders = () => ask("dialogue_folders");
/** These resolve to false if there is one by that name already. */
export const makeFolder = path => post(at("dialogue_folders", path), path);
export const moveFolder = (path, to) => post(at("dialogue_folders", path) + "?move", to);
export const moveDialogue = (path, to) => post(at("dialogues", path) + "?move", to);
/** Only an empty one can be removed. */
export const removeFolder = path => post(at("dialogue_folders", path) + "?remove", path);

/** Which of these paths is meant by a link to a dialogue? One that has been moved is still found if no other has its name. Null if there is none. */
export function findDialogue(link, paths) {
  const want = link.trim().replace(/\\/g, "/").replace(/^\/?(?:.*\/)?dialogues\//i, "").replace(/^\/+|\.txt$/gi, "").toLowerCase(), named = paths.filter(p => baseOf(p).toLowerCase() === baseOf(want));
  return paths.find(p => p === link) ?? paths.find(p => p.toLowerCase() === want) ?? (named.length === 1 ? named[0] : null);
}

const CONTEXT = { dialogue: "DIALOGUE_CONTEXT", floats: "CONTEXT" };
/** The universal context of a page, as it is written down. */
export const loadContext = async page => await text("dialogue_context", CONTEXT[page]) ?? STARTERS[page];
export const saveContext = (page, body) => ask(at("dialogue_context", CONTEXT[page]) + "?replace", { method: "POST", body });
