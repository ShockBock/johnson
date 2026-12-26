// Shaders for blood, scorch marks, fire, smoke and sparks. All shapes are worked out here, there are no pictures.

/** Looks of a sprite, see Sprites.add. */
export const LOOKS = { puff: 0, drop: 1, gout: 2, spark: 3, glow: 4 };
/** Colors of what burns. */
export const FIRES = { fire: 0, plasma: 1, electrical: 2 };
/** Shapes of a blood mark. All but `wall` lie on the ground; that one hangs on a wall and trickles. */
export const SHAPES = { pool: 0, splat: 1, drop: 2, wall: 3 };

/** What to put in Batch.object for a blood mark: its shape, a number from 0 to 999 that varies it, and how dry it is, 0 to 1. */
export const bloodCode = (shape, seed, dry) => SHAPES[shape] * 1000 + Math.floor(seed) % 1000 + Math.min(1, Math.max(0, dry)) * 0.99;

const FLOATS = 16;   // for each sprite: position and size, stretch and look, color and thickness, age, seed, heat and turn

/** Soft or shiny pictures that face the camera, drawn from the farthest to the nearest. */
export class Sprites {
  data = new Float32Array(FLOATS * 512); n = 0;
  #sorted = new Float32Array(0); #order = [];
  clear() { this.n = 0; }

  /** s: {pos, size: half its width in metres, look, fire: see FIRES, stretch: how far it is drawn out, and which way, color, thick: 0 to 1, t: how far through its life, seed, heat: 0 to about 1.3, turn} */
  add({ pos, size, look, fire = "fire", stretch = null, color, thick = 1, t = 0, seed = 0, heat = 0, turn = 0 }) {
    if ((this.n + 1) * FLOATS > this.data.length) { const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d; }
    this.data.set([pos[0], pos[1], pos[2], size, stretch?.[0] ?? 0, stretch?.[1] ?? 0, stretch?.[2] ?? 0, LOOKS[look] + 10 * FIRES[fire], color[0], color[1], color[2], thick, t, seed, heat, turn], this.n++ * FLOATS);
  }

  /** The numbers of all, farthest along `fwd` first. */
  sorted(fwd) {
    const { data: d, n } = this, far = new Float32Array(n);
    this.#order.length = n;
    for (let i = 0; i < n; i++) { const k = i * FLOATS; far[i] = d[k] * fwd[0] + d[k + 1] * fwd[1] + d[k + 2] * fwd[2]; this.#order[i] = i; }
    this.#order.sort((a, b) => far[b] - far[a]);
    if (this.#sorted.length < d.length) this.#sorted = new Float32Array(d.length);
    this.#order.forEach((from, to) => this.#sorted.set(d.subarray(from * FLOATS, (from + 1) * FLOATS), to * FLOATS));
    return this.#sorted.subarray(0, n * FLOATS);
  }
}

/** Billows that repeat, size x size: two different ones, and how steeply the first goes up to the right and upward. */
export function billows(size = 256) {
  const layer = seed => {
    let s = seed;
    const random = () => (s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0, (s >>> 8 & 0xffff) / 0xffff), out = new Float32Array(size * size);
    for (let cells = 4, weight = 0.5; cells <= 64; cells *= 2, weight *= 0.52) {
      const grid = Float32Array.from({ length: cells * cells }, random), step = size / cells, ease = f => f * f * (3 - 2 * f);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const i = Math.floor(x / step), j = Math.floor(y / step), f = ease(x / step - i), g = ease(y / step - j), i1 = (i + 1) % cells, j1 = (j + 1) % cells * cells;
        out[y * size + x] += weight * ((grid[j * cells + i] * (1 - f) + grid[j * cells + i1] * f) * (1 - g) + (grid[j1 + i] * (1 - f) + grid[j1 + i1] * f) * g);
      }
    }
    let low = Infinity, high = -Infinity;
    for (const v of out) { low = Math.min(low, v); high = Math.max(high, v); }
    return out.map(v => (v - low) / (high - low));
  };
  const a = layer(7), b = layer(1234), out = new Uint8Array(size * size * 4), at = (x, y) => a[(y + size) % size * size + (x + size) % size];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = y * size + x, slope = d => Math.max(0, Math.min(255, 127.5 + d * 127.5 * 4));
    out.set([a[k] * 255, b[k] * 255, slope(at(x + 2, y) - at(x - 2, y)), slope(at(x, y + 2) - at(x, y - 2))], k * 4);
  }
  return out;
}

const NOISE = `
float rnd(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float rnd2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wavy(vec2 p) {
  vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rnd2(i), rnd2(i + vec2(1.0, 0.0)), f.x), mix(rnd2(i + vec2(0.0, 1.0)), rnd2(i + 1.0), f.x), f.y);
}`;

// How a shiny surface throws light back: n: the way it faces, v: to the eye, l: to the light, rough: 0 to 1. The microfacet model of
// Walter et al. (2007), with Schlick's (1994) stand-ins for how much is mirrored at an angle and how much the grains hide.
const GLOSS = `
float mirrored(float c) { return 0.04 + 0.96 * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
float gloss(vec3 n, vec3 v, vec3 l, float rough) {
  float nl = dot(n, l), nv = max(dot(n, v), 0.05);
  if (nl <= 0.0) return 0.0;
  vec3 h = normalize(l + v);
  float a = max(rough * rough, 0.012), nh = max(dot(n, h), 0.0), d = nh * nh * (a * a - 1.0) + 1.0, k = a * 0.5;
  return mirrored(dot(h, v)) * a * a / (3.14159 * d * d) * nl / (4.0 * (nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
}`;

// Blood. Goes after SHADE. p: where on the mark, 1 being its edge; for those on walls y runs on down below -1.3 as far as it has trickled.
export const BLOOD = `${NOISE}${GLOSS}
const float DEEP[4] = float[](0.10, 0.07, 0.30, 0.08);   // how far in from its edge each shape reaches its full depth
float star(vec2 p, float seed) {   // a splash: a blot with rays and drops flung out past them
  float n = 11.0 + floor(rnd(seed) * 8.0), a = (atan(p.y, p.x) / 6.28318 + 0.5) * n, k = floor(a), off = abs(fract(a) - 0.5) * 2.0, r = length(p);
  float far = rnd(k + seed * 1.7), reach = 0.40 + 0.10 * wavy(p * 3.0 + seed) + 0.42 * far * far * pow(1.0 - off, 2.2);
  float e = reach - r, way = (k + 0.5) / n * 6.28318 - 3.14159, out_ = 0.62 + 0.33 * rnd(k * 3.1 + seed), size = 0.02 + 0.055 * rnd(k * 5.3 + seed);
  vec2 d = p - out_ * vec2(cos(way), sin(way)), along = vec2(cos(way), sin(way));
  d = vec2(dot(d, along) * 0.6, dot(d, vec2(-along.y, along.x)));
  return max(e, size - length(d));
}
float inside(vec2 p, int shape, float seed, float low) {   // how far within the blood a point is; below 0 there is none
  if (shape == 1) return star(p, seed);
  if (shape == 2) {
    float e = 0.8 - length(p + 0.16 * (vec2(wavy(p * 2.0 + seed), wavy(p * 2.0 + seed + 9.0)) - 0.5));
    return max(e, 0.10 - length((p - vec2(0.9, (rnd(seed) - 0.5) * 0.7)) * vec2(0.6, 1.0)));
  }
  if (shape == 3) {
    float e = star(p, seed);
    for (int i = 0; i < 5; i++) {
      float s = seed + float(i) * 17.3, x = (rnd(s) - 0.5) * 0.85, end = low * (0.25 + 0.75 * rnd(s + 1.0)), wide = 0.045 + 0.05 * rnd(s + 2.0);
      if (i == 0) end = low;
      x += 0.06 * (wavy(vec2(p.y * 1.7, s)) - 0.5);
      float down = clamp(p.y, -end, 0.0), tip = smoothstep(end * 0.55 + 0.2, 0.0, end + p.y);
      e = max(e, wide * (0.75 + 0.75 * tip) - length(vec2(p.x - x, p.y - down)));
    }
    return e;
  }
  vec2 q = p + 0.34 * (vec2(wavy(p * 1.6 + seed), wavy(p * 1.6 + seed + 31.0)) - 0.5) + 0.09 * (vec2(wavy(p * 5.0 + seed), wavy(p * 5.0 - seed)) - 0.5);
  float e = 0.72 - length(q);
  for (int i = 0; i < 6; i++) {
    float a = rnd(seed + float(i)) * 6.28318, r = 0.7 + 0.25 * rnd(seed + float(i) * 2.3);
    e = max(e, 0.015 + 0.08 * pow(rnd(seed + float(i) * 3.7), 2.0) - length(p - r * vec2(cos(a), sin(a))));
  }
  return e;
}
float depth_(vec2 p, int shape, float seed, float low) { float t = clamp(inside(p, shape, seed, low) / DEEP[shape], 0.0, 1.0); return t * (2.0 - t); }
// across, upward, out_: the ways p.x and p.y go in the world, and out of the surface. code: see bloodCode
void blood(vec3 across, vec3 upward, vec3 out_, vec2 p, float low, vec3 color, float code, vec3 w) {
  int shape = int(code / 1000.0);
  float seed = mod(floor(code), 1000.0), dry = min(fract(code) / 0.985, 1.0), e = inside(p, shape, seed, low);
  if (e <= 0.0) discard;
  float deep = depth_(p, shape, seed, low), s = 0.015;
  dry = 1.0 - pow(1.0 - dry, 1.0 + 2.0 * (1.0 - deep));   // it dries from the edges, where it is thin
  float rough = mix(0.14, 1.0, dry);
  // Wet, it bulges and wobbles a little. Dry, it is a flat crust
  vec2 slope = vec2(depth_(p + vec2(s, 0.0), shape, seed, low) - deep, depth_(p + vec2(0.0, s), shape, seed, low) - deep) / s * (shape == 2 ? 0.24 : 0.10);
  vec2 q = p * 2.6 + seed;
  slope += 0.34 * smoothstep(0.35, 0.75, wavy(p * 1.3 - seed)) * (vec2(wavy(q + vec2(0.3, 0.0)) - wavy(q - vec2(0.3, 0.0)), wavy(q + vec2(0.0, 0.3)) - wavy(q - vec2(0.0, 0.3)))) * deep;
  slope = slope * mix(1.0, 0.25, dry) + dry * 0.25 * (vec2(rnd2(floor(p * 60.0)), rnd2(floor(p * 60.0) + 7.0)) - 0.5);
  vec3 n = normalize(out_ - across * slope.x - upward * slope.y), v = cross(uRight, uUp);
  vec3 wet = linear(color) * mix(1.7, 1.05, deep), old = wet * 0.22 + max(wet.r, max(wet.g, wet.b)) * vec3(0.045, 0.014, 0.007);
  vec3 b = mix(wet, old * (0.75 + 0.5 * wavy(p * 13.0 + seed)), smoothstep(0.0, 1.0, dry));
  float cover = smoothstep(0.0, 0.035, e) * mix(0.82, 0.97, deep);
  light(b, n, out_, w, 1.0, cover, vec3(0.0), vec3(0.0));
  // What shines on it: the sun or the lamps, the sky all around, and whatever goes off nearby
  float lit = uSun.w > 0.0 ? 1.0 - shadow(out_, w) / uSun.w : 0.0;
  vec3 back = reflect(-v, n), shine = uTint * min(gloss(n, v, uSun.xyz, rough) * mix(6.0, 0.5, rough) * lit * min(uSun.w * 2.0, 1.0), 3.0);
  shine += uTint * mirrored(dot(n, v)) * (1.0 - rough) * (1.0 - rough) * mix(0.05, 0.42, smoothstep(0.2, 0.75, back.z + 0.5 * (wavy(q * 0.8 + 5.0) - 0.5))) * mix(0.6, 1.0, lit);   // broken up, as by what stands around
  for (int i = 0; i < 4; i++) {
    vec3 d = uFlash[i].xyz - w; float r = length(d);
    if (uFlash[i].w > 0.0) shine += min(gloss(n, v, d / max(r, 0.01), max(rough, 0.2)) * uFlash[i].w * 3.0 / (1.0 + r * r * 0.35), 3.0) * vec3(1.0, 0.85, 0.65);
  }
  oColor.rgb = pow(pow(oColor.rgb, vec3(2.2)) + shine, vec3(1.0 / 2.2));
}`;

const BURNING = `
// The color of something so hot, 0 to about 1.3
vec3 burning(float h, int fire) {
  vec3 low = fire == 1 ? vec3(0.02, 0.30, 0.08) : fire == 2 ? vec3(0.05, 0.10, 0.50) : vec3(0.42, 0.05, 0.01);
  vec3 mid = fire == 1 ? vec3(0.18, 0.95, 0.30) : fire == 2 ? vec3(0.25, 0.55, 1.00) : vec3(1.00, 0.42, 0.06);
  vec3 high = fire == 1 ? vec3(0.75, 1.00, 0.70) : fire == 2 ? vec3(0.75, 0.92, 1.00) : vec3(1.00, 0.84, 0.42);
  vec3 c = mix(vec3(0.0), low, smoothstep(0.0, 0.25, h));
  c = mix(c, mid, smoothstep(0.2, 0.5, h)); c = mix(c, high, smoothstep(0.5, 0.85, h));
  return mix(c, vec3(1.0, 0.99, 0.95), smoothstep(0.85, 1.2, h));
}`;

// Where something went off. Goes after BLOOD. heat: how much of it still glows
export const SCORCH = `${BURNING}
vec4 scorch(vec2 p, float seed, float dark, float heat) {
  float r = length(p), a = atan(p.y, p.x), n = wavy(p * 3.0 + seed) * 0.6 + wavy(p * 9.0 + seed) * 0.3 + wavy(p * 26.0) * 0.1;
  float rays = wavy(vec2(cos(a), sin(a)) * 7.0 + seed) * 0.65 + wavy(vec2(cos(a), sin(a)) * 19.0 - seed) * 0.35;
  float soot = 1.0 - smoothstep(0.05, 0.55 + 0.45 * rays, r + (n - 0.5) * 0.35);
  float ember = heat * smoothstep(0.62, 0.8, wavy(p * 11.0 + seed) * 0.6 + wavy(p * 31.0 - seed) * 0.4 + 0.25 * heat) * (1.0 - smoothstep(0.1, 0.55, r));
  return vec4(mix(vec3(0.035, 0.03, 0.026), burning(0.25 + ember * 0.6, 0), ember), max(soot * dark, ember));
}`;

export const SPRITE_VS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
layout(location=0) in vec4 iA; layout(location=1) in vec4 iB; layout(location=2) in vec4 iC; layout(location=3) in vec4 iD;
uniform mat4 uVP, uLight; uniform vec3 uRight, uUp, uFwd, uFocus; uniform vec4 uSun; uniform sampler2DShadow uShadow;
out vec2 vP; flat out vec2 vAlong; flat out vec4 vColor, vLife; flat out float vDepth, vSize, vLit, vLong; flat out int vLook, vFire; out vec3 vWorld;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0, s = vec2(dot(iB.xyz, uRight), dot(iB.xyz, uUp));
  float l = length(s), long_ = iA.w + l * 0.5;
  vAlong = l > 1e-4 ? s / l : vec2(cos(iD.w), sin(iD.w));
  vec2 at = vAlong * q.x * long_ + vec2(-vAlong.y, vAlong.x) * q.y * iA.w;
  vWorld = iA.xyz + uRight * at.x + uUp * at.y;
  vP = q; vColor = iC; vLife = iD; vSize = iA.w; vLong = long_ / iA.w; vDepth = dot(iA.xyz - uFocus, uFwd);
  vLook = int(mod(iB.w, 10.0) + 0.5); vFire = int(iB.w / 10.0);
  vLit = 0.0;
  if (uSun.w > 0.0) { vec3 p = (uLight * vec4(iA.xyz, 1.0)).xyz * 0.5 + 0.5; vLit = textureLod(uShadow, p, 0.0) * min(uSun.w * 2.0, 1.0); }
  gl_Position = uVP * vec4(vWorld, 1.0);
}`;

// Colors come out already multiplied by how much they cover, so fire can add light and smoke take it away in one go.
export const SPRITE_FS = `#version 300 es
precision highp float;
in vec2 vP; flat in vec2 vAlong; flat in vec4 vColor, vLife; flat in float vDepth, vSize, vLit, vLong; flat in int vLook, vFire; in vec3 vWorld;
uniform sampler2D uBillows, uSurface; uniform highp sampler2D uDepth; uniform vec3 uRight, uUp, uTint; uniform vec4 uSun, uFlash[4]; uniform float uSpan; uniform highp int uOver;
out vec4 o;
${GLOSS}${BURNING}
// A direction on the picture, and out of it, in the world
vec3 world(vec3 n) { vec2 s = vAlong * n.x + vec2(-vAlong.y, vAlong.x) * n.y; return normalize(uRight * s.x + uUp * s.y + cross(uRight, uUp) * n.z); }
vec3 liquid(vec3 n) {   // blood in the air
  vec3 v = cross(uRight, uUp), t = pow(uTint, vec3(1.0 / 2.2));
  float shine = gloss(n, v, uSun.xyz, 0.3) * 3.0 * vLit + 0.3 * mirrored(dot(n, v)) * smoothstep(-0.2, 0.8, reflect(-v, n).z);
  return vColor.rgb * t * (0.42 + 0.36 * max(dot(n, uSun.xyz), 0.0) * vLit) + t * min(shine * 0.5, 0.45);
}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  if (uOver == 1 && texelFetch(uSurface, at, 0).zw == vec2(0.0)) discard;   // over the walls in front of the player only
  float room = (texelFetch(uDepth, at, 0).r * 2.0 - 1.0) * uSpan - vDepth, r2 = dot(vP, vP), t = vLife.x, thick = vColor.a, seed = vLife.y;
  if (vLook == 4) {
    float f = max(1.0 - r2, 0.0);
    o = vec4(vColor.rgb * thick * f * f * f * smoothstep(-vSize, 0.0, room), 0.0);
    return;
  }
  if (vLook == 3) {   // brightest at its head
    if (room < 0.0) discard;
    float f = (1.0 - abs(vP.y)) * pow(vP.x * 0.5 + 0.5, 1.6) * smoothstep(1.0, 0.85, vP.x);
    o = vec4(burning(vLife.z, vFire) * f * thick * 1.5, 0.0);
    return;
  }
  if (vLook == 1) {   // a drop, drawn out behind
    if (room < 0.0) discard;
    float x = vP.x, w = sqrt(max(1.0 - x * x, 0.0)) * mix(1.0, 0.45 + 0.55 * smoothstep(-1.0, 0.7, x), min(vLong - 1.0, 1.0)), y = vP.y / max(w, 0.01);
    if (abs(y) >= 1.0) discard;
    o = vec4(liquid(world(vec3(x * 0.6 / vLong, y * 0.9, sqrt(1.0 - y * y) + 0.1))) , 1.0);
    return;
  }
  vec2 wide = vec2(vP.x * vLong, vP.y), from = fract(vec2(seed * 0.137, seed * 0.311));
  if (vLook == 2) {   // a gout: a sheet of blood that tears into strings
    if (room < 0.0) discard;
    vec4 a = texture(uBillows, wide * vec2(0.11, 0.3) + from), b = texture(uBillows, wide * vec2(0.3, 0.8) - from);
    float d = (1.0 - r2) * 0.7 + (a.r - 0.5) * 1.9 + (b.g - 0.5) * 1.3 - 0.2 - t * 1.1;
    if (d < 0.0 || r2 > 1.0) discard;
    o = vec4(liquid(world(vec3((0.5 - a.ba) * 1.4 + (0.5 - b.ba) * 1.2 + vP * 0.5, 0.9))) * mix(0.75, 1.1, smoothstep(0.0, 0.3, d)), 1.0) * smoothstep(0.0, 0.05, d);
    return;
  }
  if (r2 >= 1.0) discard;
  // A puff: billows that roll as it grows, and are eaten away with age
  float ball = sqrt(1.0 - r2), soft = clamp((room + vSize * ball * 0.6) / (vSize * 0.9), 0.0, 1.0);
  if (soft <= 0.0) discard;
  vec4 a = texture(uBillows, vP * mix(0.17, 0.13, t) + from + vec2(0.0, -t * 0.05)), b = texture(uBillows, vP * mix(0.42, 0.34, t) - from.yx + vec2(t * 0.06, 0.0));
  float d = (1.0 - r2) * 1.15 + (a.r - 0.5) * 1.3 + (b.g - 0.5) * 0.65 - 0.25 - t * 0.55, cover = smoothstep(0.0, 0.6, d) * soft * thick * smoothstep(1.0, 0.7, r2);
  if (cover <= 0.002) discard;
  vec3 n = world(vec3(vP * 0.8 + (0.5 - a.ba) * 2.2 + (b.g - 0.5) * 0.3, ball + 0.25));
  vec3 smoke = vColor.rgb * pow(uTint, vec3(1.0 / 2.2)) * (0.62 + 0.16 * n.z + 0.5 * max(dot(n, uSun.xyz), 0.0) * vLit) * mix(0.8, 1.1, b.g);
  for (int i = 0; i < 4; i++) { vec3 l = uFlash[i].xyz - vWorld; float r = length(l); smoke += vColor.rgb * vec3(1.0, 0.72, 0.4) * uFlash[i].w * 0.35 * (0.4 + 0.6 * max(dot(n, l / max(r, 0.01)), 0.0)) / (1.0 + r * r * 0.35); }
  float heat = vLife.z * clamp(0.25 + d * 0.8 + (b.g - 0.5) * 0.9, 0.0, 1.25), hot = smoothstep(0.08, 0.4, heat);
  o = vec4(mix(smoke, burning(heat, vFire) * 1.15, hot) * cover, cover * mix(1.0, 0.75, hot));
}`;
