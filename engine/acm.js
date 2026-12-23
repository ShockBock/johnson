// Decoder for Interplay's ACM sound format, as used by Fallout 2.
// Written for this project from the format as documented by Marko Kreen's libacm (ISC licence, see ATTRIBUTIONS.md).
//
// A header of 14 bytes is followed by blocks of rows x 2^level samples. In each block every column (a frequency band)
// says how its values are packed, and inverse subband filtering turns the columns back into sound.

const TERNARY = [1, 3, 9], NEAR = [-2, -1, 1, 2], FAR = [-3, -2, 2, 3], WIDE = [-4, -3, -2, -1, 1, 2, 3, 4];

/** Decode a file to {samples: Int16Array, channels, rate}. */
export function decodeAcm(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 14 || (view.getUint32(0, true) & 0xffffff) !== 0x032897) throw new Error("Not an ACM file");
  const total = view.getUint32(4, true), attrs = view.getUint16(12, true), level = attrs & 15, rows = attrs >> 4, cols = 1 << level;
  if (!rows || total > 1e8) throw new Error("Broken ACM file");
  const bits = new Bits(bytes, 14), samples = new Int16Array(total), block = new Int32Array(rows * cols), wrap = new Int32Array(2 * cols);
  const amp = new Int32Array(0x10000), MID = 0x8000;
  let done = 0;
  while (done < total && !bits.over) {
    const count = 1 << bits.take(4), step = bits.take(16);
    for (let i = 0, v = 0; i < count; i++, v += step) amp[MID + i] = v;
    for (let i = 1, v = -step; i <= count; i++, v -= step) amp[MID - i] = v;
    for (let c = 0; c < cols; c++) column(bits, block, amp, c, cols, rows);
    if (bits.over) break;
    if (level) synthesize(block, wrap, level, rows);
    for (let i = 0; i < block.length && done < total; i++) samples[done++] = block[i] >> level;
  }
  return { samples, channels: view.getUint16(8, true), rate: view.getUint16(10, true) };
}

// Unpack one column of a block
function column(bits, block, amp, c, cols, rows) {
  const kind = bits.take(5), MID = 0x8000;
  let r = 0;
  const put = v => { if (r < rows) block[r++ * cols + c] = amp[MID + v]; };
  const digits = (width, base, n, off) => { let v = bits.take(width); for (let k = 0; k < n; k++) { put(v % base - off); v = Math.floor(v / base); } };
  if (kind === 0) { while (r < rows) put(0); return; }
  if (kind >= 3 && kind <= 16) { while (r < rows) put(bits.take(kind) - (1 << kind - 1)); return; }
  while (r < rows) switch (kind) {
    // a 0 bit is a zero, or two in the odd kinds, where 10 is a single one
    case 17: if (!bits.take(1)) { put(0); put(0); } else if (!bits.take(1)) put(0); else put(bits.take(1) ? 1 : -1); break;
    case 18: put(bits.take(1) ? (bits.take(1) ? 1 : -1) : 0); break;
    case 19: digits(5, 3, TERNARY.length, 1); break;
    case 20: if (!bits.take(1)) { put(0); put(0); } else if (!bits.take(1)) put(0); else put(NEAR[bits.take(2)]); break;
    case 21: put(bits.take(1) ? NEAR[bits.take(2)] : 0); break;
    case 22: digits(7, 5, 3, 2); break;
    case 23: if (!bits.take(1)) { put(0); put(0); } else if (!bits.take(1)) put(0); else if (!bits.take(1)) put(bits.take(1) ? 1 : -1); else put(FAR[bits.take(2)]); break;
    case 24: if (!bits.take(1)) put(0); else if (!bits.take(1)) put(bits.take(1) ? 1 : -1); else put(FAR[bits.take(2)]); break;
    case 26: if (!bits.take(1)) { put(0); put(0); } else if (!bits.take(1)) put(0); else put(WIDE[bits.take(3)]); break;
    case 27: put(bits.take(1) ? WIDE[bits.take(3)] : 0); break;
    case 29: digits(7, 11, 2, 5); break;
    default: throw new Error("Broken ACM file");
  }
}

// Join the bands pairwise, coarsest first, until one is left. wrap keeps each filter's last two values for the next lot of rows.
function synthesize(block, wrap, level, rows) {
  const batch = level > 9 ? 1 : (2048 >> level) - 2, cols = 1 << level;
  for (let from = 0; from < rows; from += batch) {
    const n = Math.min(batch, rows - from), base = from * cols;
    let memory = 0;
    for (let width = cols >> 1, count = n * 2; width >= 1; width >>= 1, count *= 2) {
      for (let i = 0; i < width; i++, memory += 2) {
        let a = wrap[memory], b = wrap[memory + 1], p = base + i;
        for (let k = 0; k < count; k += 2) {
          const c = block[p]; block[p] = a + 2 * b + c; p += width;
          const d = block[p]; block[p] = 2 * c - b - d; p += width;
          a = c; b = d;
        }
        wrap[memory] = a; wrap[memory + 1] = b;
      }
      if (width === cols >> 1) for (let k = 0; k < count; k++) block[base + k * width]++;
    }
  }
}

class Bits {
  #data; #pos; #hold = 0; #have = 0;
  over = false;
  constructor(data, pos) { this.#data = data; this.#pos = pos; }
  take(n) {
    while (this.#have < n) {
      if (this.#pos >= this.#data.length + 4) this.over = true;
      this.#hold += (this.#data[this.#pos++] ?? 0) * 2 ** this.#have;
      this.#have += 8;
    }
    const v = this.#hold & (1 << n) - 1;
    this.#hold = Math.floor(this.#hold / 2 ** n);
    this.#have -= n;
    return v;
  }
}
