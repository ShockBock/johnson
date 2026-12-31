// The Sync button of the campaign designer and the dialogue editor, by way of the local server (serve.py and sync.py). Hidden unless their files are in a repository of their own.
import { el } from "../game/dom.js";
import { ask } from "../game/fallout2.js";

const EVERY = 10000, WORDS = { waiting: "Sync", syncing: "Syncing...", synced: "Synced", offline: "Offline", failed: "Sync failed" };

export class SyncButton {
  #timer = 0; #off = false; #busy = false;
  /** open() gives the path of the open file in the repository, if any. before() saves what isn't yet. */
  constructor(open, before = async () => {}) {
    this.open = open; this.before = before;
    this.root = el("button.word", { hidden: true, onclick: () => this.#sync() });
    this.#look();
  }
  dispose() { this.#off = true; clearTimeout(this.#timer); }
  async #look() {
    try { const now = await ask("sync"); if (!this.#busy) this.#show(now); if (!now.linked) return; } catch { /* the server has stopped, or is an old one: saving says so */ }
    if (!this.#off) this.#timer = setTimeout(() => this.#look(), EVERY);
  }
  async #sync() {
    if (this.#busy) return;
    this.#busy = true;
    this.root.textContent = WORDS.syncing;
    try { await this.before(); this.#show(await ask("sync", { method: "POST" })); } catch (e) { this.root.textContent = WORDS.failed; this.root.title = e.message; } finally { this.#busy = false; }
  }
  #show({ linked, state, problem, at, stale = [], conflicts = [] }) {
    this.root.hidden = !linked;
    const newer = stale.includes(this.open());
    this.root.textContent = newer ? "Changed elsewhere: reopen" : conflicts.length && state === "synced" ? "Synced, conflicts: " + conflicts.length : WORDS[state] ?? state;
    this.root.title = [problem, at && "Last synced " + new Date(at * 1000).toLocaleString("en-US"), ...conflicts].filter(Boolean).join("\n");
  }
}
