// Dialogues, by way of the local server (serve.py and mapfiles.py)
import { ask } from "../../game/fallout2.js";
import { STARTER } from "./context.js";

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
/** [{name, changed}], the latest first. */
export const savedDialogues = () => ask("dialogues");
export const loadDialogue = name => text("dialogues", name);
/** Save the text of a dialogue under a name. Resolves to false if there is one by that name already and replace isn't set. */
export const saveDialogue = async (name, body, replace = false) => (await ask(at("dialogues", name) + (replace ? "?replace" : ""), { method: "POST", body })).saved;

/** The universal context, as it is written down. */
export const loadContext = async () => await text("dialogue_context", "CONTEXT") ?? STARTER;
export const saveContext = body => ask(at("dialogue_context", "CONTEXT") + "?replace", { method: "POST", body });
