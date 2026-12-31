// The app: a page to connect to the private repository, one to choose an editor from, and the editors themselves.
import { el } from "../game/dom.js";
import { ask } from "../game/fallout2.js";

const ui = document.getElementById("ui"), TOKENS = "https://github.com/settings/personal-access-tokens/new?name=Johnson%20Tools&contents=write";
const STATES = { waiting: "Not synced yet", syncing: "Syncing...", synced: "Synced", offline: "Offline", failed: "Sync failed" };
const post = (what, body) => ask(what, { method: "POST", body });
let editor = null, home = null;

const show = root => ui.replaceChildren(root);
function told({ state, problem, at, unsent, conflicts = [] }) {
  return [STATES[state] + (at && state !== "syncing" ? ", " + new Date(at * 1000).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : ""), problem, unsent && `Files to send: ${unsent}`, ...conflicts].filter(Boolean).join("\n");
}

/** Ask for the repository and a token. */
function connect(repo = "") {
  const note = el("p.note", { role: "status" }), field = (name, more) => el("input.glass", { required: true, spellcheck: false, autocapitalize: "off", autocomplete: "off", "aria-label": name, ...more });
  const where = field("Repository", { type: "text", placeholder: "owner/name", value: repo }), token = field("Token", { type: "password", placeholder: "github_pat_..." }), go = el("button", {}, "Connect");
  go.type = "submit";
  const form = el("form", { onsubmit: async e => {
    e.preventDefault();
    go.disabled = true; note.textContent = "Downloading...";
    try {
      const now = await post("settings", JSON.stringify({ repo: where.value, token: token.value }));
      navigator.storage?.persist?.();   // so that the browser doesn't clear it when space runs short
      if (now.problem) throw new Error(now.problem);
      choose();
    } catch (e) { note.textContent = e.message; go.disabled = false; }
  } },
    el("ol", {}, el("li", {}, el("a", { href: TOKENS, target: "_blank", rel: "noopener" }, "Make a token")), el("li", {}, "Only select repositories: the campaign's"), el("li", {}, "Contents: Read and write"), el("li", {}, "Paste it here")),
    el("label", {}, "Repository", where), el("label", {}, "Token", token), go);
  home = null;
  show(el(".screen.title.home", {}, el("h1.small", {}, "Connect"), form, repo ? el("nav.small", {}, el("button", { onclick: () => choose() }, "Back")) : "", note));
}

/** Choose an editor. */
function choose() {
  const note = el("p.note", { role: "status", style: { whiteSpace: "pre-line" } }), update = el("button", { hidden: true, onclick: () => navigator.serviceWorker.getRegistration().then(r => r?.waiting?.postMessage("update")) }, "Update");
  const look = async (how = () => ask("sync")) => { try { const now = await how(); if (home === me) { note.textContent = told(now); me.repo = now.repo; } } catch (e) { note.textContent = e.message; } };
  const open = async (load, name) => { note.textContent = "Loading..."; try { await start(await load()); } catch (e) { console.error(e); note.textContent = `Can't open the ${name}.`; } };
  const me = home = { look, update, repo: "" };
  show(el(".screen.title.home", {}, el("h1", {}, "Johnson"),
    el("nav", {},
      el("button", { onclick: () => open(async () => (await import("../mod_tools/campaign_designer/designer.js")).openDesigner, "designer") }, "Campaign designer"),
      el("button", { onclick: () => open(async () => (await import("../mod_tools/flowchat/flowchat.js")).openFlowchat, "dialogue editor") }, "Dialogue editor")),
    el("nav.small", {}, el("button", { onclick: () => { note.textContent = STATES.syncing; look(() => post("sync")); } }, "Sync"), update, el("button", { onclick: () => connect(me.repo) }, "New token"), el("button", { onclick: () => leave(note) }, "Sign out")),
    note));
  look();
  updates();
}

let sure = 0;
/** Take the token and all files off this device. */
async function leave(note) {
  const { unsent } = await ask("sync");
  if (Date.now() - sure > 6000) { sure = Date.now(); note.textContent = unsent ? `Files not on GitHub yet: ${unsent}. They will be lost. Press again to sign out.` : "Removes the files and token from this device. Press again to sign out."; return; }
  await post("forget");
  connect();
}

/* The Back button of Android leaves an editor, as EXIT does, and not the app */
async function start(open) {
  const back = () => { editor.dispose(); editor = null; if (history.state?.editor) history.back(); choose(); };
  editor = await open(back);
  home = null;
  show(editor.root);
  history.pushState({ editor: true }, "");
}
window.addEventListener("popstate", () => { if (editor) { history.pushState({ editor: true }, ""); editor.exit(); } });

/* Android may end the app at any time once it is out of sight */
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState === "hidden") { try { await editor?.keep(); } finally { fetch("api/sync", { method: "POST", keepalive: true }).catch(() => {}); } } else if (home) home.look(() => post("sync"));
});
window.addEventListener("online", () => fetch("api/sync", { method: "POST" }).then(() => home?.look()).catch(() => {}));

/* A new version is used from the next start, or at once by way of Update */
async function updates() {
  const it = await navigator.serviceWorker.getRegistration(), mark = () => { if (home && it?.waiting) home.update.hidden = false; };
  mark();
  it?.addEventListener("updatefound", () => it.installing?.addEventListener("statechange", mark));
}

async function begin() {
  if (!navigator.serviceWorker) throw new Error("Use Chrome, and https.");
  const had = !!navigator.serviceWorker.controller;
  await navigator.serviceWorker.register("sw.js", { type: "module", updateViaCache: "none" });
  if (!navigator.serviceWorker.controller) await new Promise(done => navigator.serviceWorker.addEventListener("controllerchange", done, { once: true }));
  if (had) navigator.serviceWorker.addEventListener("controllerchange", async () => { await editor?.keep(); location.reload(); });
  const { repo } = await ask("settings");
  if (!repo) return connect();
  if (history.state?.editor) history.replaceState(null, "");
  choose();
  home.look(() => post("sync"));
}
begin().catch(e => show(el(".screen.title.home", {}, el("p.note", {}, "Can't start. " + e.message))));
