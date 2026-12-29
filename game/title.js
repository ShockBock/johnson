import { el } from "./dom.js";
import { browseFolder, linkFallout2 } from "./fallout2.js";
import { CHANGES, KINDS } from "./changes.js";

/** The title page. Without Fallout 2 the way in is to link it. */
export function titleScreen({ status, newGame, link, settings, changes, exit }) {
  return {
    root: el(".screen.title", {},
      el("h1", {}, "Project Johnson"),
      el("nav", {},
        status.linked ? el("button", { onclick: newGame }, "New game") : el("button", { onclick: link }, "Link to Fallout 2 folder"),
        el("button", { onclick: settings }, "Settings"),
        el("button", { onclick: changes }, "Change log"),
        el("button", { onclick: exit }, "Exit game")),
      ...(status.linked ? [] : [el("p.note", {}, status.problem ?? "You need your own copy of Fallout 2.")])),
    key(code) {
      if (code === "KeyN" || code === "KeyL") (status.linked ? newGame : link)();
      else if (code === "KeyS") settings();
      else if (code === "KeyC") changes();
      else if (code === "KeyE") exit();
    }
  };
}

/** Sliders for how loud sound effects and music are. */
export function volumes(sounds) {
  const slider = (name, of, done = () => {}) => {
    const percent = () => Math.round(of.volume * 100) + "%", value = el("span", {}, percent());
    const input = el("input", { type: "range", min: 0, max: 100, value: of.volume * 100, "aria-label": name + " volume", oninput: () => { of.volume = input.value / 100; value.textContent = percent(); }, onchange: done, onkeydown: e => { if (e.key !== "Escape") e.stopPropagation(); } });
    return el("label.volume", {}, el("b", {}, name), input, value);
  };
  return [slider("Sound effects", sounds, () => sounds.ui("message")), slider("Music", sounds.music)];
}

export function settingsScreen({ status, sounds, link, tools, back }) {
  return {
    root: el(".screen.title", {},
      el("h1.small", {}, "Settings"),
      el("nav", {},
        el("button", { onclick: link }, "Link to Fallout 2 folder"),
        el("p.note", {}, status.problem ?? status.path ?? "Not linked"),
        ...volumes(sounds),
        el("button", { onclick: tools }, "Mod tools"),
        el("button", { onclick: back }, "Back"))),
    key(code) { if (code === "Escape") back(); }
  };
}

export function toolsScreen({ dialogues, maps, campaigns, back }) {
  const note = el("p.note", { role: "status" });
  return {
    root: el(".screen.title", {},
      el("h1.small", {}, "Mod tools"),
      el("nav", {},
        el("button", { onclick: dialogues }, "Dialogue editor"),
        el("button", { onclick: maps }, "Map editor"),
        el("button", { onclick: campaigns }, "Campaign designer"),
        el("button", { onclick: back }, "Back")),
      note),
    say(text) { note.textContent = text; },
    key(code) { if (code === "Escape") back(); else if (code === "KeyD") dialogues(); else if (code === "KeyM") maps(); else if (code === "KeyC") campaigns(); }
  };
}

/** What changed in each commit, newest first. */
export function changesScreen({ back }) {
  const day = d => new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  const line = change => { const [text, cite] = [].concat(change); return el("li", {}, text, ...(cite ? [" ", el("cite", {}, `(${cite})`)] : [])); };
  const list = el(".changes.glass", { tabIndex: 0 }, ...CHANGES.flatMap((c, i) => [
    ...(c.date === CHANGES[i - 1]?.date ? [] : [el("h2", {}, day(c.date))]),   // once for all the commits of a day
    el("section", {}, el("p", {}, c.title, el("code", {}, c.commit ?? "next commit")),
      ...KINDS.filter(k => c[k]).flatMap(k => [el("h3", {}, k), el("ul", {}, ...c[k].map(line))]))]),
    el("p.sources", {}, "Full references are in ATTRIBUTIONS.md."));
  return {
    root: el(".screen.dim", {}, el(".panel.log.metal", {}, el("h2", {}, "CHANGE LOG"), list, el("button.word", { onclick: back }, "BACK"))),
    key(code) {
      const by = { ArrowDown: 40, ArrowUp: -40, PageDown: list.clientHeight * 0.9, PageUp: -list.clientHeight * 0.9, Home: -1e6, End: 1e6 }[code];
      if (code === "Escape") back(); else if (by && document.activeElement !== list) list.scrollBy(0, by);
    }
  };
}

/** Look through the folders on this computer for Fallout 2. done() is called once it is linked. */
export function folderScreen({ start, done, cancel }) {
  const where = el("input.glass", { type: "text", spellcheck: false, "aria-label": "Folder" });
  const list = el(".folders.glass", {}), spots = el(".places", {}), note = el("p.warn", { role: "alert" });
  const choose = el("button.word", { onclick: () => link() }, "LINK THIS FOLDER");
  let here = null, asked = 0;

  const go = async path => {
    const turn = ++asked;
    let f;
    try { f = await browseFolder(path); } catch (e) { if (turn === asked) note.textContent = e.message; return; }
    if (turn !== asked) return;   // a later click got there first
    here = f;
    where.value = f.path;
    note.textContent = f.game ? "Fallout 2's files are here." : "";
    choose.disabled = !f.game;
    const row = (name, to, cls = "") => el("button" + cls, { onclick: () => go(to) }, name);
    list.replaceChildren(...(f.up ? [row("..", f.up)] : []), ...f.folders.map(d => row(d.name, d.path, d.game ? ".game" : "")), ...(f.folders.length ? [] : [el("p", {}, "No folders in here.")]));
    list.scrollTop = 0;
    spots.replaceChildren(...f.places.map((p, i) => el("button" + (p === f.path ? ".on" : ""), { title: p, onclick: () => go(p) }, i === 0 ? "Home" : p === "/" ? "Computer" : p.split(/[\\/]/).filter(Boolean).at(-1))));
  };
  const link = async () => {
    choose.disabled = true;
    try { done(await linkFallout2(here.path)); } catch (e) { note.textContent = e.message; choose.disabled = false; }
  };
  where.onkeydown = e => {
    e.stopPropagation();
    if (e.key === "Enter") go(where.value.trim());
    if (e.key === "Escape") cancel();
  };
  choose.disabled = true;
  go(start).then(() => { if (!here) go(null); });   // the old folder may be gone
  return {
    root: el(".screen.dim", {}, el(".panel.finder.metal", {},
      el("h2", {}, "Link to Fallout 2 folder"), el("p", {}, "Find the folder with master.dat in it. Nothing in it is changed."),
      where, el(".split", {}, spots, list), note, el(".ends", {}, choose, el("button.word", { onclick: cancel }, "CANCEL")))),
    key(code) { if (code === "Escape") cancel(); else if (code === "Backspace" && here?.up) go(here.up); }
  };
}

/** Leave: stop the server, and close the tab if the browser lets us. */
export async function exitGame() {
  try { await fetch("quit", { method: "POST" }); } catch { /* already gone, or served some other way */ }
  window.close();
  document.body.replaceChildren(el(".screen.title", {}, el("p", {}, "You can close this tab.")));
}
