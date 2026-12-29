// The player's Fallout 2 install, by way of the local server (serve.py and fallout2.py)

export async function ask(path, options) {
  let reply;
  try { reply = await fetch("api/" + path, options); } catch { throw new Error("The game's server has stopped. Start the game again."); }
  if (!(reply.headers.get("Content-Type") ?? "").includes("json")) throw new Error("Exit game on the title page, then start it again.");
  const body = await reply.json();
  if (!reply.ok) throw new Error(body.problem);
  return body;
}

/** {linked, path, problem} */
export const fallout2Status = () => ask("fallout2").catch(e => ({ linked: false, path: null, problem: e.message }));
/** Look into a folder: {path, up, folders: [{name, path, game}], places, game}. No path means home. */
export const browseFolder = path => ask("folders?" + new URLSearchParams({ path: path ?? "" }));
/** Use a folder. Throws with the reason when Fallout 2 isn't in it. */
export const linkFallout2 = path => ask("fallout2", { method: "POST", body: JSON.stringify({ path }) });

/** Names of all sound effects, and one of them as an ACM file. */
export const soundNames = () => ask("sounds").catch(() => []);
export const soundFile = name => file("sounds", name);
/** The same for music. */
export const musicNames = () => ask("music").catch(() => []);
export const musicFile = name => file("music", name);

async function file(kind, name) {
  const reply = await fetch(`api/${kind}/` + encodeURIComponent(name));
  if (!reply.ok) throw new Error(`No ${name} in ${kind}`);
  return new Uint8Array(await reply.arrayBuffer());
}
