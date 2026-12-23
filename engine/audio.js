/** Plays short sounds. load(name) must give {samples: Int16Array, rate} for a mono sound; each is loaded once. */
export class Audio {
  #context = null; #master = null; #volume = 1; #ready = new Map();

  constructor(load) { this.load = load; }

  /** Browsers allow sound only after a click or key press: call this from one. */
  unlock() {
    if (!this.#context) {
      this.#context = new AudioContext();
      this.#master = this.#context.createGain();
      this.#master.gain.value = this.#volume;
      this.#master.connect(this.#context.destination);
    }
    if (this.#context.state === "suspended") this.#context.resume();
  }

  set volume(v) { this.#volume = v; if (this.#master) this.#master.gain.value = v; }
  get volume() { return this.#volume; }

  /** Fetch and decode ahead of time. Resolves to the samples, or null when there is no such sound. */
  prepare(name) {
    if (!this.#ready.has(name)) this.#ready.set(name, this.load(name).catch(() => null));
    return this.#ready.get(name);
  }
  forget() { this.#ready.clear(); }

  /** volume 0 to 1, pan -1 (left) to 1 (right). A sound that takes too long to load is dropped. */
  async play(name, { volume = 1, pan = 0 } = {}) {
    if (!this.#context || !this.#volume || volume < 0.01) return;
    const asked = performance.now(), sound = await this.prepare(name), c = this.#context;
    if (!sound?.samples.length || performance.now() - asked > 400) return;
    if (!sound.buffer) {
      sound.buffer = c.createBuffer(1, sound.samples.length, sound.rate);
      const out = sound.buffer.getChannelData(0);
      for (let i = 0; i < out.length; i++) out[i] = sound.samples[i] / 32768;
    }
    const source = c.createBufferSource(), gain = c.createGain(), panner = c.createStereoPanner();
    source.buffer = sound.buffer;
    gain.gain.value = volume;
    panner.pan.value = pan;
    source.connect(gain).connect(panner).connect(this.#master);
    source.start();
  }
}
