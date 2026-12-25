import { musicNames, musicFile, fallout2Status } from "./fallout2.js";
import { clamp } from "../engine/math.js";

/** Fallout 2's soundtrack: files and titles. The Vault of the Future is Fallout's: Fallout 2 doesn't have it, but it is played if it was added. */
export const TRACKS = {
  akiss: "A Kiss to Build a Dream On", "01hub": "A Trader's Life", "22vcity": "All Clear Signal", "17arroyo": "Beyond the Canyon", "19reno": "Biggest Little City in the World",
  "23world": "California Revisited", "10labone": "City of Lost Angels", "14necro": "City of the Dead", "07desert": "Desert Wind", "18modoc": "Dream Town", "16follow": "Followers' Credo",
  "24redd": "Gold Slouch", "12junktn": "Industrial Junk", "05raider": "Khans of New California", "21sf": "Many Contrasts", "03wrldmp": "Moribund World", "20car": "My Chrysalis Highwayman",
  "06vault": "The Vault of the Future", "13carvrn": "Underground Troubles", "08vats": "Vats of Goo"
};
/** What plays where. */
export const PLACES = { title: "07desert", urban: "10labone", vault: "06vault" };
const FADE = 1.5;   // seconds

/** Music for where the player is, or what they picked from the jukebox, over and over. All from the linked Fallout 2. */
export class Music {
  names = new Set();
  old = false;             // the server is from before an update, and may not know about music
  where = null; picked = null;
  playing = null;          // the file that is on, or about to be
  #now = null; #turn = 0;

  constructor(audio) {
    this.audio = audio;
    this.volume = Number(localStorage.getItem("music") ?? 0.6);
  }

  get volume() { return this.audio.musicVolume; }
  set volume(v) { this.audio.musicVolume = clamp(v, 0, 1) || 0; localStorage.setItem("music", this.audio.musicVolume); }

  /** The tracks there are, by title: [file, title]. */
  get tracks() { return Object.entries(TRACKS).filter(([n]) => this.names.has(n)); }

  /** Read the list of tracks after the folder is linked. */
  async refresh() {
    this.names = new Set(await musicNames());
    if (!this.names.size) this.old = (await fallout2Status()).old !== false;
    this.#stop();
    this.#tune();
  }

  /** Somewhere else: "title", "urban", "vault", or null for silence. The jukebox stays on until the title page. */
  at(where) {
    this.where = where;
    if (where === "title" || !where) this.picked = null;
    this.#tune();
  }
  /** Put on a track, or null for the music of the place. */
  pick(name) { this.picked = name; this.#tune(); }

  #stop() { this.#turn++; this.playing = null; this.#now?.(FADE); this.#now = null; }

  async #tune() {
    const name = this.picked ?? PLACES[this.where], want = this.names.has(name) ? name : null;
    if (want === this.playing) return;
    this.#stop();
    if (!want) return;
    const turn = this.#turn;
    this.playing = want;
    try {
      const sound = await decode(await musicFile(want));
      if (turn === this.#turn) this.#now = this.audio.loop(sound, FADE);
    } catch (e) {
      console.error(e);
      if (turn === this.#turn) this.playing = null;
    }
  }
}

function decode(bytes) {
  return new Promise((ok, no) => {
    const worker = new Worker(new URL("../engine/acm_worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => { worker.terminate(); data.problem ? no(new Error(data.problem)) : ok(data); };
    worker.onerror = e => { worker.terminate(); no(new Error(e.message)); };
    worker.postMessage(bytes.buffer, [bytes.buffer]);
  });
}
