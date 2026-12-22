import { el } from "./dom.js";

/** The title page. */
export function titleScreen({ newGame, exit }) {
  return el(".screen.title", {},
    el("h1", {}, "Project Johnson"),
    el("nav", {}, el("button", { onclick: newGame }, "New game"), el("button", { onclick: exit }, "Exit game")));
}

/** Leave: stop the server that ./play.sh started, and close the tab if the browser lets us. */
export async function exitGame() {
  try { await fetch("quit", { method: "POST" }); } catch { /* already gone, or served some other way */ }
  window.close();
  document.body.replaceChildren(el(".screen.title", {}, el("p", {}, "You can close this tab.")));
}
