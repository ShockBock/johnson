/** Plays short sounds, and music. load(name) must give {samples: Int16Array, rate} for a mono sound; each is loaded once. */
export class Audio {
  #context = null; #master = null; #volume = 1; #ready = new Map(); #allowed = false; #music = null; #musicVolume = 1;

  constructor(load) { this.load = load; }

  /** Browsers allow sound only after a click or key press: call this from one. */
  unlock() {
    this.#open();
    this.#allowed = true;
    if (this.#context.state === "suspended") this.#context.resume();
  }

  #open() {
    if (this.#context) return;
    const c = this.#context = new AudioContext(), gain = v => { const g = c.createGain(); g.gain.value = v; g.connect(c.destination); return g; };
    this.#master = gain(this.#volume);
    this.#music = gain(this.#musicVolume);
  }

  set musicVolume(v) { this.#musicVolume = v; if (this.#music) this.#music.gain.value = v; }
  get musicVolume() { return this.#musicVolume; }

  /** Play music over and over: {rate, parts}, samples from -1 to 1 for each channel. It waits until the browser allows sound. Returns what ends it: stop(seconds to fade). */
  loop({ rate, parts }, fade) {
    this.#open();
    const c = this.#context, source = c.createBufferSource(), gain = c.createGain(), buffer = c.createBuffer(parts.length, parts[0].length, rate);
    parts.forEach((p, i) => buffer.copyToChannel(p, i));
    source.buffer = buffer;   // only once it is filled: Firefox plays what is in it at this moment
    source.loop = true;
    gain.gain.value = 0;   // also while the sound is still held back, or tracks ended by then would be heard
    gain.gain.setValueAtTime(0, c.currentTime);
    gain.gain.linearRampToValueAtTime(1, c.currentTime + fade);
    source.connect(gain).connect(this.#music);
    source.start();
    return over => {
      const t = c.currentTime, level = gain.gain.value;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(level, t);
      gain.gain.linearRampToValueAtTime(0, t + over);
      source.stop(t + over);
      source.onended = () => gain.disconnect();
    };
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
    if (!this.#allowed || !this.#volume || volume < 0.01) return;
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
