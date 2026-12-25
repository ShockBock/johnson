import { decodeAcm } from "./acm.js";

// Decodes long sounds away from the game, which would stop for half a second otherwise. In: a file's buffer. Out: {rate, parts}, one part for each channel.
onmessage = ({ data }) => {
  try {
    const { samples, channels, rate } = decodeAcm(new Uint8Array(data)), n = Math.floor(samples.length / channels);
    const parts = Array.from({ length: channels }, (_, c) => { const out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = samples[i * channels + c] / 32768; return out; });
    postMessage({ rate, parts }, parts.map(p => p.buffer));
  } catch (e) { postMessage({ problem: e.message }); }
};
