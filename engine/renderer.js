import { MESHES } from "./meshes.js";
import { cross, dot, norm } from "./math.js";
import { BLOOD, SCORCH, SPRITE_VS, SPRITE_FS, Sprites, billows } from "./effects.js";

const STRIDE = 18;   // floats per instance: 3x4 matrix by columns, colour, kind, object number, group
// Only walls open up around the player.
export const KIND = { solid: 0, wall: 2, wallX: 2.25, wallY: 2.5, post: 2.75, cross: 2.875, glow: 3 };
/** The object number of the ground: decals show on that alone, and the grid. */
export const GROUND = 1;
/** The kind for a box of the world, by the line it runs along. */
export const wallKind = box => ({ x: KIND.wallX, y: KIND.wallY, corner: KIND.post, cross: KIND.cross })[box.run] ?? KIND.wall;

const LAY = 16;   // numbers for a square of ground, see Tiles.square()

/**
 * A growable list of instances for each mesh. Each belongs to a numbered object: lines are drawn where objects meet, and
 * cavity within them. box() starts a new object, add() goes on with the last; next() starts one by hand. What is added belongs to `group`,
 * a number: groups other than 0 can be faded out, see Renderer.render.
 */
export class Batch {
  lists = {};
  group = 0;
  constructor(first = 2) { this.first = this.object = first; }
  clear() { for (const l of Object.values(this.lists)) l.n = 0; this.object = this.first; }
  next() { this.object++; }
  #slot(mesh) {
    const l = this.lists[mesh] ??= { data: new Float32Array(STRIDE * 64), n: 0 };
    if ((l.n + 1) * STRIDE > l.data.length) { const d = new Float32Array(l.data.length * 2); d.set(l.data); l.data = d; }
    return [l.data, l.n++ * STRIDE];
  }
  /** Instance from three axis columns (already scaled) and an origin. */
  add(mesh, x, y, z, o, color, kind = KIND.solid) {
    const [d, i] = this.#slot(mesh);
    d[i] = x[0]; d[i + 1] = x[1]; d[i + 2] = x[2];
    d[i + 3] = y[0]; d[i + 4] = y[1]; d[i + 5] = y[2];
    d[i + 6] = z[0]; d[i + 7] = z[1]; d[i + 8] = z[2];
    d[i + 9] = o[0]; d[i + 10] = o[1]; d[i + 11] = o[2];
    d[i + 12] = color[0]; d[i + 13] = color[1]; d[i + 14] = color[2]; d[i + 15] = kind; d[i + 16] = this.object; d[i + 17] = this.group;
  }
  /** Axis-aligned box from corner to corner. */
  box(x0, y0, z0, x1, y1, z1, color, kind = KIND.solid) {
    this.next();
    this.add("cube", [x1 - x0, 0, 0], [0, y1 - y0, 0], [0, 0, z1 - z0], [(x0 + x1) / 2, (y0 + y1) / 2, z0], color, kind);
  }
}

/** Mark the ground: a circle with these half-axes around x, y, where the ground is about as high as z. inner: from 0 to 1, for a ring that glows; 0 for blood, whose
 *  shape is told by batch.object, see bloodCode; below 0 for soot, which darkens the ground by that much, with batch.object to vary it and batch.group for how much of it still glows, 0 to 1. */
export function mark(batch, x, y, z, a, b, color, inner = 0) {
  const UNDER = z < 1 ? 0.35 : 0.02, OVER = 0.2;   // the ground may fall and rise by this much within it. Upper floors are level, and their sides stay clean
  batch.add("cube", [a[0] * 2, a[1] * 2, 0], [b[0] * 2, b[1] * 2, 0], [0, 0, UNDER + OVER], [x, y, z - UNDER], color, inner);
}

// Shading is that of Blender's viewport in Matcap mode, with its default matcap, Cavity and object outline. A matcap is a picture of
// a lit ball: a surface takes the colour of the point on the ball that faces the same way. Written from how Blender behaves.
const SHADE = `
uniform sampler2D uMatcap; uniform vec3 uRight, uUp; uniform vec4 uFlash[4];
uniform highp sampler2DShadow uShadow; uniform mat4 uLight; uniform vec4 uSun; uniform vec3 uTint;   // uSun: the way to the sun, and how dark shadows are
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oSurface;
vec3 linear(vec3 c) { return pow(c, vec3(2.2)); }
// How much of the sun is kept from a point: by what stands in the way, or by facing away from it
float shadow(vec3 n, vec3 w) {
  if (uSun.w <= 0.0) return 0.0;
  float facing = smoothstep(0.02, 0.16, dot(n, uSun.xyz));
  vec3 p = (uLight * vec4(w + n * 0.03, 1.0)).xyz * 0.5 + 0.5;
  vec2 px = 1.0 / vec2(textureSize(uShadow, 0));
  float lit = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) lit += texture(uShadow, vec3(p.xy + vec2(x, y) * px, p.z));
  return uSun.w * (1.0 - facing * lit / 9.0);
}
vec4 surface(vec2 n, float object) {   // for the cavity pass: which way it faces on the screen, and which object it is
  return vec4(n * 0.5 + 0.5, floor(object / 256.0) / 255.0, mod(object, 256.0) / 255.0);
}
// b: color in linear light, n: which way it faces, flat_: the same without the bumps, shine: how much gloss it has,
// lamps: the light on it, in place of that of the matcap; 0 for the matcap
void light(vec3 b, vec3 n, vec3 flat_, vec3 w, float object, float a, vec3 shine, vec3 lamps) {
  vec2 v = vec2(dot(n, uRight), dot(n, uUp)), uv = v * 0.496 + 0.5;
  vec3 diffuse = texture(uMatcap, vec2(uv.x * 0.5, uv.y)).rgb, gloss = texture(uMatcap, vec2(uv.x * 0.5 + 0.5, uv.y)).rgb;
  vec3 c = (lamps.g > 0.0 ? b * lamps + gloss * shine : (b * diffuse + gloss * shine) * uTint) * (1.0 - shadow(flat_, w));
  for (int i = 0; i < 4; i++) {
    vec3 d = uFlash[i].xyz - w; float r = length(d);
    c += b * uFlash[i].w * 0.6 * (0.35 + 0.65 * max(dot(n, d / max(r, 0.01)), 0.0)) / (1.0 + r * r * 0.35);
  }
  oColor = vec4(pow(c, vec3(1.0 / 2.2)), a);
  oSurface = surface(vec2(dot(flat_, uRight), dot(flat_, uUp)), object);
}
void shade(vec3 base, vec3 n, vec3 w, float object, float a) { light(linear(base), n, n, w, object, a, vec3(1.0), vec3(0.0)); }`;

// The lines of the grid on open ground, every metre and stronger every ten: how much light is left
const GRID = `
float lines(vec2 p, float step_, float w) {
  vec2 d = abs(fract(p / step_ + 0.5) - 0.5) * step_;
  vec2 l = 1.0 - smoothstep(w * 0.5, w * 0.5 + 0.8 / uZoom, d);
  return max(l.x, l.y);
}
float grid(vec2 p) { return (1.0 - uGridOne * uGrid * lines(p, 1.0, 0.012) * smoothstep(9.0, 30.0, uZoom)) * (1.0 - uGridTen * uGrid * lines(p, 10.0, 0.05)); }`;

const SOLID = `
// How solid the wall is here: a flat window on the screen around the player, clear in the middle and fading evenly to its rim.
// The proportions are those of Fallout's own mask, 129 x 98 pixels. uEgg.w is half its width in metres.
float solid() {
  vec3 d = vWorld - uEgg.xyz;
  vec2 p = vec2(dot(d, uRight), dot(d, uUp) - 0.75) / uEgg.w + 1e-5;
  float clear = length(p / vec2(0.64, 0.65)), rim = length(p / vec2(1.0, 0.76));
  if (rim >= 1.0) return 1.0;
  return clear <= 1.0 ? 0.0 : (1.0 - 1.0 / clear) / (1.0 / rim - 1.0 / clear);
}`;

const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 iX; layout(location=3) in vec3 iY; layout(location=4) in vec3 iZ; layout(location=5) in vec3 iO;
layout(location=6) in vec4 iColor; layout(location=7) in vec2 iObject;
uniform mat4 uVP; uniform vec4 uEgg; uniform highp int uGhost; uniform vec3 uFwd; uniform float uFoot; uniform sampler2D uShown;
out vec3 vNormal, vWorld, vColor; flat out float vKind, vFront, vObject, vShown;
out vec2 vPlace; flat out vec3 vX, vY;   // for blood
void main() {
  vPlace = aPos.xy; vX = iX; vY = iY;
  vWorld = iO + iX * aPos.x + iY * aPos.y + iZ * aPos.z;
  vNormal = iX * (aNormal.x / dot(iX, iX)) + iY * (aNormal.y / dot(iY, iY)) + iZ * (aNormal.z / dot(iZ, iZ));
  vColor = iColor.rgb; vKind = iColor.a; vObject = iObject.x;
  vShown = iObject.y > 0.0 ? texelFetch(uShown, ivec2(int(iObject.y), 0), 0).r : 1.0;
  // Does this piece of wall stand between the camera and the player? Whole pieces count, by the line they run along, as in Fallout.
  // Those of the storeys below uFoot, where the player stands, don't.
  vFront = 0.0;
  if (iColor.a >= 2.0 && iColor.a < 3.0 && uEgg.w > 0.0 && iO.z > uFoot) {
    vec2 far = iO.xy + 0.5 * vec2(iX.x, iY.y), in_ = smoothstep(-0.3, -0.05, uEgg.xy - far);
    vFront = iColor.a == 2.25 ? in_.y : iColor.a == 2.5 ? in_.x : iColor.a == 2.75 ? min(in_.x, in_.y) : iColor.a == 2.875 ? max(in_.x, in_.y)
      : smoothstep(0.0, 0.3, dot(uEgg.xy - iO.xy, normalize(uFwd.xy)));
  }
  gl_Position = (uGhost == 1 ? vShown > 0.0 && (vFront > 0.0 || vShown < 1.0) : vFront <= 0.0 && vShown >= 1.0) ? uVP * vec4(vWorld, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  // The floor of an upper storey is level with the tops of the walls it lies on. Being 5 mm nearer in depth, though not in the picture, it hides them
  // cleanly, as if they were cut off below it; and when the storey is hidden they are whole.
  if (iObject.x == 1.0 && iObject.y > 0.0) gl_Position.z = (uVP * vec4(vWorld - uFwd * 0.005, 1.0)).z;
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vNormal, vWorld, vColor; flat in float vKind, vFront, vObject, vShown;
uniform highp int uGhost; uniform vec4 uEgg; uniform float uGrid, uZoom;
${SHADE}
${GRID.replace("uGridOne", "0.17").replace("uGridTen", "0.13")}
${SOLID}
void main() {
  if (vKind == 3.0) { oColor = vec4(vColor, 1.0); oSurface = vec4(0.0); return; }
  vec3 n = normalize(vNormal);
  shade(vObject == 1.0 && n.z > 0.9 ? vColor * grid(vWorld.xy) : vColor, n, vWorld, vObject, uGhost == 1 ? mix(1.0, solid(), vFront) * vShown : 1.0);   // 1 is a floor
}`;

// Blood on a wall: a square that hangs from 1.3 times the size of the splash above its middle to as far down as it has run.
const WALL_BLOOD_FS = `#version 300 es
precision highp float;
in vec3 vNormal, vWorld, vColor; in vec2 vPlace; flat in float vObject; flat in vec3 vX, vY;
${SHADE}${BLOOD}
void main() {
  float high = 2.6 * length(vY) / length(vX);
  blood(normalize(vX), normalize(vY), normalize(vNormal), vec2(vPlace.x * 2.6, 1.3 - (0.5 - vPlace.y) * high), high - 2.6, vColor, vObject, vWorld);
}`;

// Tiles with textures. Same light, but the colors and bumps come from the maps of the tile's category, a layer in each.
const TILE_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=8) in vec2 aUv; layout(location=9) in vec4 aTangent;
layout(location=2) in vec3 iX; layout(location=3) in vec3 iY; layout(location=4) in vec3 iZ; layout(location=5) in vec3 iO;
layout(location=6) in vec4 iColor; layout(location=7) in vec2 iObject;
uniform mat4 uVP; uniform vec4 uEgg; uniform highp int uGhost; uniform vec3 uFwd; uniform float uLayer, uFoot; uniform sampler2D uShown;
out vec3 vNormal, vWorld, vColor; out vec4 vTangent; out vec2 vUv; flat out float vFront, vObject, vLayer, vShown;
void main() {
  mat3 m = mat3(iX, iY, iZ);
  vWorld = iO + m * aPos; vNormal = m * vec3(aNormal.xy, aNormal.z / dot(iZ, iZ)); vTangent = vec4(m * aTangent.xyz, aTangent.w);
  vUv = aUv; vColor = iColor.rgb; vObject = iObject.x; vFront = 0.0; vLayer = uLayer;
  vShown = iObject.y > 0.0 ? texelFetch(uShown, ivec2(int(iObject.y), 0), 0).r : 1.0;
  if (iColor.a >= 2.0 && iColor.a < 3.0 && uEgg.w > 0.0 && iO.z > uFoot) {   // as for plain walls. The wall is the south or west 0.2 m of the cell
    vec2 in_ = smoothstep(-0.3, -0.05, uEgg.xy - (iO.xy - 0.3));
    vFront = iColor.a == 2.25 ? in_.y : iColor.a == 2.5 ? in_.x : iColor.a == 2.75 ? min(in_.x, in_.y) : iColor.a == 2.875 ? max(in_.x, in_.y)
      : smoothstep(0.0, 0.3, dot(uEgg.xy - iO.xy, normalize(uFwd.xy)));
  }
  gl_Position = (uGhost == 1 ? vShown > 0.0 && (vFront > 0.0 || vShown < 1.0) : vFront <= 0.0 && vShown >= 1.0) ? uVP * vec4(vWorld, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
// Flat squares of ground, that lean to the heights of their corners. The two triangles meet along the line from south-west to north-east.
const GROUND_TILE_VS = `#version 300 es
layout(location=0) in vec3 iAt; layout(location=1) in vec4 iUv; layout(location=2) in vec4 iHeights; layout(location=3) in vec4 iPart; layout(location=4) in float iGroup;   // its cell and layer; the picture's south-west and north-east corner; NW NE SW SE; how much of the cell it covers; group
uniform mat4 uVP; uniform highp int uGhost; uniform vec3 uFwd; uniform sampler2D uShown;
out vec3 vNormal, vWorld, vColor; out vec4 vTangent; out vec2 vUv; flat out float vFront, vObject, vLayer, vShown;
void main() {
  vec2 p = vec2[](vec2(0.0), vec2(1.0, 0.0), vec2(1.0), vec2(0.0), vec2(1.0), vec2(0.0, 1.0))[gl_VertexID];
  vec2 at = mix(iPart.xy, iPart.zw, p);   // only what is level is ever cut
  vec4 h = iHeights;
  vec2 rise = gl_VertexID < 3 ? vec2(h.w - h.z, h.y - h.w) : vec2(h.y - h.x, h.x - h.z);
  float z = p.y > 0.5 ? (p.x > 0.5 ? h.y : h.x) : p.x > 0.5 ? h.w : h.z;
  vWorld = vec3(iAt.xy + at, z); vNormal = vec3(-rise, 1.0); vTangent = vec4(1.0, 0.0, rise.x, 1.0);
  vUv = mix(iUv.xy, iUv.zw, at); vColor = vec3(1.0); vObject = 1.0; vFront = 0.0; vLayer = iAt.z;
  vShown = iGroup > 0.0 ? texelFetch(uShown, ivec2(int(iGroup), 0), 0).r : 1.0;
  gl_Position = (uGhost == 1 ? vShown > 0.0 && vShown < 1.0 : vShown >= 1.0) ? uVP * vec4(vWorld, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  if (iGroup > 0.0 && gl_Position.x != 2.0) gl_Position.z = (uVP * vec4(vWorld - uFwd * 0.005, 1.0)).z;   // over the tops of the walls it lies on, see VS
}`;
const TILE_FS = `#version 300 es
precision highp float; precision highp sampler2DArray;
in vec3 vNormal, vWorld, vColor; in vec4 vTangent; in vec2 vUv; flat in float vFront, vObject, vLayer, vShown;
uniform highp int uGhost; uniform vec4 uEgg; uniform float uGrid, uZoom; uniform vec3 uFill, uKey, uKeyFrom;
uniform sampler2DArray uAlbedo, uBumps, uRough, uMetal;
${SHADE}
${GRID.replace("uGridOne", "0.25").replace("uGridTen", "0.2")}
${SOLID}
void main() {
  vec3 at = vec3(vUv, vLayer), n = normalize(vNormal), t = normalize(vTangent.xyz - n * dot(n, vTangent.xyz));
  vec4 base = texture(uAlbedo, at);
  vec2 xy = texture(uBumps, at).rg * 2.0 - 1.0;
  vec3 bump = normalize(t * xy.x + cross(n, t) * vTangent.w * xy.y + n * sqrt(max(0.05, 1.0 - dot(xy, xy))));
  float smooth_ = 1.0 - texture(uRough, at).r, metal = texture(uMetal, at).r;
  vec3 b = base.rgb * linear(vColor);
  if (vObject == 1.0) { if (n.z > 0.8) b *= grid(vWorld.xy); }
  else if (n.z > 0.9 && vWorld.z < 0.01) {   // the grid, on the floor of a vault
    vec2 d = abs(fract(vWorld.xy + 0.5) - 0.5), l = 1.0 - smoothstep(0.006, 0.006 + 0.8 / uZoom, d);
    b *= 1.0 - 0.25 * uGrid * max(l.x, l.y) * smoothstep(9.0, 30.0, uZoom);
  }
  light(b, bump, n, vWorld, vObject, base.a * (uGhost == 1 ? mix(1.0, solid(), vFront) * vShown : 1.0), mix(vec3(smooth_), b * 6.0 * (0.3 + smooth_), metal), uFill + uKey * max(dot(bump, uKeyFrom), 0.0));
  if (vObject == 1.0 && n.z > 0.98) oSurface = surface(vec2(uRight.z, uUp.z), vObject);   // no lines where the ground begins to slope
}`;

// Marks on the ground: a decal is a box that holds a piece of ground. For each point of the picture it covers, the depth says where what is
// seen there is; if that is ground, and within the circle, it is painted. So they follow slopes, curbs and rubble.
const DECAL_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=2) in vec3 iX; layout(location=3) in vec3 iY; layout(location=4) in vec3 iZ; layout(location=5) in vec3 iO; layout(location=6) in vec4 iColor; layout(location=7) in vec2 iObject;
uniform mat4 uVP; flat out vec3 vX, vY, vO; flat out vec4 vColor; flat out float vTop; flat out vec2 vCode;
void main() { vCode = iObject; vTop = iO.z + iZ.z; vX = iX / dot(iX, iX); vY = iY / dot(iY, iY); vO = iO; vColor = iColor; gl_Position = uVP * vec4(iO + iX * aPos.x + iY * aPos.y + iZ * aPos.z, 1.0); }`;
const DECAL_FS = `#version 300 es
precision highp float;
flat in vec3 vX, vY, vO; flat in vec4 vColor; flat in float vTop; flat in vec2 vCode;
uniform highp sampler2D uDepth; uniform sampler2D uSurface; uniform vec3 uFocus, uAcross, uUpward, uInto;
${SHADE}${BLOOD}${SCORCH}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 at = vec3(gl_FragCoord.xy / vec2(textureSize(uDepth, 0)), texelFetch(uDepth, p, 0).r) * 2.0 - 1.0;
  vec3 w = uFocus + uAcross * at.x + uUpward * at.y + uInto * at.z;
  ivec2 object = ivec2(texelFetch(uSurface, p, 0).zw * 255.0 + 0.5);
  if (object.x != 0 || !(object.y == 1 || (object.y == 2 && w.z < 0.03))) discard;   // 2 is all of a vault, floor and walls
  if (w.z < vO.z || w.z > vTop) discard;   // another storey
  vec2 on = 2.0 * vec2(dot(w - vO, vX), dot(w - vO, vY)); float r = length(on);
  if (r > 1.0 || r < vColor.a) discard;
  if (vColor.a > 0.0) { oColor = vec4(vColor.rgb, 1.0); return; }   // a ring, that glows
  if (vColor.a < 0.0) { oColor = scorch(on, vCode.x, -vColor.a, vCode.y); return; }
  blood(normalize(vX), normalize(vY), vec3(0.0, 0.0, 1.0), on, 0.0, vColor.rgb, vCode.x, w);
}`;

// Seen from the sun, for its shadows. What glows casts none.
const SUN_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=2) in vec3 iX; layout(location=3) in vec3 iY; layout(location=4) in vec3 iZ; layout(location=5) in vec3 iO; layout(location=6) in vec4 iColor;
uniform mat4 uLight;
void main() { gl_Position = iColor.a == 3.0 ? vec4(2.0, 2.0, 2.0, 1.0) : uLight * vec4(iO + iX * aPos.x + iY * aPos.y + iZ * aPos.z, 1.0); }`;
// The flat tiles of upper floors, seen from the sun. The ground has nothing below it to cast a shadow on.
const SUN_TILE_VS = `#version 300 es
layout(location=0) in vec3 iAt; layout(location=2) in vec4 iHeights; layout(location=3) in vec4 iPart; layout(location=4) in float iGroup;
uniform mat4 uLight;
void main() {
  vec2 p = vec2[](vec2(0.0), vec2(1.0, 0.0), vec2(1.0), vec2(0.0), vec2(1.0), vec2(0.0, 1.0))[gl_VertexID];
  gl_Position = iGroup > 0.0 ? uLight * vec4(iAt.xy + mix(iPart.xy, iPart.zw, p), iHeights.x, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const SUN_FS = `#version 300 es
void main() {}`;

const GROUND_VS = `#version 300 es
uniform float uZ; uniform mat4 uVP; uniform vec2 uCentre; uniform float uReach; out vec3 vWorld;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vWorld = vec3(uCentre + q * uReach, uZ);
  gl_Position = uVP * vec4(vWorld, 1.0);
}`;

const GROUND_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform sampler2D uCells; uniform vec2 uSize; uniform float uGrid, uZoom, uZ;
${SHADE}
${GRID.replace("uGridOne", "0.17").replace("uGridTen", "0.13")}
void main() {
  bool inside = all(greaterThanEqual(vWorld.xy, vec2(0.0))) && all(lessThan(vWorld.xy, uSize));
  vec2 cell = inside ? texelFetch(uCells, ivec2(vWorld.xy), 0).rg : vec2(0.42, 0.0);
  if (abs(cell.g - 0.5) < 0.1 || (cell.g > 0.5) != (uZ < 0.0)) discard;   // a tile lies there; or the roads, which are drawn by themselves, lower down
  float s = cell.r;
  vec3 c = vec3(s);
  if (inside) c *= grid(vWorld.xy);
  shade(c, vec3(0.0, 0.0, 1.0), vWorld, 1.0, 1.0);
}`;

const FULL_VS = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;

// Puts the picture together: cavity and outlines for the scene, the same for the walls in front of the player, and those over it.
// The scene is drawn at uScale times the size of the screen, and averaged here.
const FINISH_FS = `#version 300 es
precision highp float;
uniform sampler2D uColor, uSurface, uFrontColor, uFrontSurface; uniform highp int uScale, uFront; out vec4 o;
uniform vec4 uShock[4];   // blasts bend the light: where on the screen, how wide the ring is and by how much
float soften(float c, float limit) { return c < 0.5 / limit ? c * (1.0 - c * limit) : 0.25 / limit; }
// lines: whether the alpha tells how much of the lines is to be seen
vec4 finish(sampler2D color, sampler2D surface, ivec2 p, bool lines) {
  vec4 c = texelFetch(color, p, 0), me = texelFetch(surface, p, 0);
  vec3 light = pow(c.rgb, vec3(2.2)); float some = lines ? c.a : 1.0;
  if (me.zw == vec2(0.0)) return vec4(light, c.a);
  ivec2 top = textureSize(surface, 0) - 1;
  vec4 e = texelFetch(surface, min(p + ivec2(uScale, 0), top), 0), w = texelFetch(surface, max(p - ivec2(uScale, 0), ivec2(0)), 0);
  vec4 n = texelFetch(surface, min(p + ivec2(0, uScale), top), 0), s = texelFetch(surface, max(p - ivec2(0, uScale), ivec2(0)), 0);
  if (e.zw == w.zw && n.zw == s.zw) {   // edges that stick out are lit and those that go in are darkened
    float bend = 2.0 * ((n.y - s.y) + (e.x - w.x));
    if (abs(bend) > 0.012) light *= 1.0 + some * (bend < 0.0 ? -2.0 * soften(-bend, 0.7) : 2.0 * soften(bend, 0.5));
  }
  vec4 other = vec4(e.zw != me.zw && e.zw != vec2(0.0), w.zw != me.zw && w.zw != vec2(0.0), n.zw != me.zw && n.zw != vec2(0.0), s.zw != me.zw && s.zw != vec2(0.0));
  return vec4(light * (1.0 - 0.25 * some * dot(other, vec4(1.0))), c.a);
}
void main() {
  vec3 sum = vec3(0.0); vec2 at = gl_FragCoord.xy;
  for (int i = 0; i < 4; i++) if (uShock[i].w > 0.0) {
    vec2 d = gl_FragCoord.xy - uShock[i].xy; float l = length(d), off = (l - uShock[i].z) / (uShock[i].z * 0.16 + 4.0);
    at -= d / max(l, 1.0) * uShock[i].w * exp(-off * off);
  }
  ivec2 from = clamp(ivec2(at), ivec2(0), textureSize(uColor, 0) / uScale - 1);
  for (int x = 0; x < uScale; x++) for (int y = 0; y < uScale; y++) {
    ivec2 p = from * uScale + ivec2(x, y);
    vec3 c = finish(uColor, uSurface, p, true).rgb;
    if (uFront == 1) { vec4 f = finish(uFrontColor, uFrontSurface, p, false); c = mix(c, f.rgb, f.a); }
    sum += min(c, 1.0);
  }
  o = vec4(pow(sum / float(uScale * uScale), vec3(1.0 / 2.2)), 1.0);
}`;

// Outlines: the marked bodies are drawn flat into a mask, then what is just outside the mask takes its colour, with slow bands of
// brightness rolling down as Fallout 2's cycling outline colours did. To hold still while the view zooms and moves, the mask is
// antialiased, so that a line lies between pixels and always has the same weight, and the bands keep to the world, not the screen.
const MASK_FS = `#version 300 es
precision highp float;
in vec3 vColor; out vec4 o;
void main() { o = vec4(vColor, 1.0); }`;

const OUTLINE_FS = `#version 300 es
precision highp float;
uniform sampler2D uMask; uniform float uWidth, uTime; uniform vec2 uBands; out vec4 o;   // uBands: the band at the bottom of the screen, and bands in a pixel
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), size = textureSize(uMask, 0);
  float inside = texelFetch(uMask, p, 0).a, near = 0.0;
  if (inside > 0.99) discard;
  int w = int(uWidth);
  vec4 n = vec4(0.0);
  for (int x = -w; x <= w; x++) for (int y = -w; y <= w; y++) {
    vec4 m = texelFetch(uMask, clamp(p + ivec2(x, y), ivec2(0), size - 1), 0);
    float a = m.a * clamp(uWidth + 1.0 - length(vec2(x, y)), 0.0, 1.0);
    if (a > near) { near = a; n = m / m.a; }
  }
  if (near < 0.01) discard;
  float wave = 0.5 + 0.5 * sin(6.2831853 * (-uBands.x - gl_FragCoord.y * uBands.y - uTime * 0.7));
  float beat = 0.88 + 0.12 * sin(uTime * 5.0);
  o = vec4(mix(n.rgb * 0.5, mix(n.rgb, vec3(1.0), 0.28), wave * wave) * beat, near * (1.0 - inside));
}`;

const LINE_FS = `#version 300 es
precision highp float;
uniform vec3 uLine; out vec4 o;
void main() { o = vec4(uLine, 1.0); }`;

const BAND = 0.9;   // metres from one bright band of an outline to the next

/** The bands of brightness on outlines, counted up the picture: which one is at the bottom of the screen, and how many there are to a pixel, of which `px` make a CSS pixel. */
export function bands(camera, px) {
  return [(dot(camera.focus, camera.up) - camera.height / 2 / camera.zoom) / BAND, 1 / (px * camera.zoom * BAND)];
}

export class Renderer {
  dynamic = new Batch(40000);
  decals = new Batch();   // see mark()
  blood = new Batch();    // blood on walls: a "quad" each, with bloodCode as its object
  sprites = new Sprites();
  marked = new Batch();   // bodies to outline, each in its outline colour
  #static = null;
  #buffers = new Map();
  #layers = null;

  constructor(canvas) {
    const gl = this.gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL2 is not available in this browser.");
    this.canvas = canvas;
    this.main = this.#program(VS, FS);
    this.ground = this.#program(GROUND_VS, GROUND_FS);
    this.finish = this.#program(FULL_VS, FINISH_FS);
    this.mask = this.#program(VS, MASK_FS);
    this.outline = this.#program(FULL_VS, OUTLINE_FS);
    this.line = this.#program(VS, LINE_FS);
    this.tile = this.#program(TILE_VS, TILE_FS);
    this.groundTile = this.#program(GROUND_TILE_VS, TILE_FS);
    this.decal = this.#program(DECAL_VS, DECAL_FS);
    this.lay = { vao: gl.createVertexArray(), buffer: gl.createBuffer(), count: 0 };   // the squares of ground
    gl.bindVertexArray(this.lay.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lay.buffer);
    [[3, 0], [4, 12], [4, 28], [4, 44], [1, 60]].forEach(([n, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, LAY * 4, at); gl.vertexAttribDivisor(i, 1); });
    gl.bindVertexArray(null);
    this.sun = this.#program(SUN_VS, SUN_FS);
    this.sunTile = this.#program(SUN_TILE_VS, SUN_FS);
    this.gore = this.#program(VS, WALL_BLOOD_FS);
    this.sprite = this.#program(SPRITE_VS, SPRITE_FS);
    this.swarm = { vao: gl.createVertexArray(), buffer: gl.createBuffer() };
    gl.bindVertexArray(this.swarm.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.swarm.buffer);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
    this.billows = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.billows);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, billows(256));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    this.#makeShadow();
    this.maskMap = gl.createTexture();
    this.maskFbo = gl.createFramebuffer();
    this.maskDraw = gl.createFramebuffer(); this.maskSamples = gl.createRenderbuffer();   // drawn here, with several samples in a pixel
    this.maskSize = [0, 0];
    this.meshes = {};
    for (const [name, { faces, edges }] of Object.entries(MESHES)) {
      const upload = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return { buffer: b, count: data.length / 6 }; };
      this.meshes[name] = { faces: upload(faces), edges: upload(edges) };
    }
    this.emptyVao = gl.createVertexArray();
    this.cells = gl.createTexture();
    this.shown = gl.createTexture();   // how much there is to see of each group
    gl.bindTexture(gl.TEXTURE_2D, this.shown);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    this.#loadMatcap();
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
  }

  #makeShadow() {
    const gl = this.gl, size = this.shadowSize = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE)), t = this.shadow = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // Draw what the sun sees of the ground in view. Returns the matrix that goes with it.
  #castShadows(camera, s) {
    const gl = this.gl, size = this.shadowSize, r = norm(cross([0, 0, 1], s)), u = cross(s, r), far = camera.reach(), focus = camera.ground(camera.width / 2, camera.height / 2);
    const wide = far + 3 + this.tall, high = far * s[2] + 3 + this.tall, deep = far + 60 + this.tall;
    // Moves by whole points of the picture, so that edges don't crawl as the camera goes
    const snap = (axis, half) => { const px = 2 * half / size; return Math.round(dot(focus, axis) / px) * px; };
    const at = [snap(r, wide), snap(u, high), dot(focus, s)], [a, b, c] = [1 / wide, 1 / high, -1 / deep];
    const m = new Float32Array([r[0] * a, u[0] * b, s[0] * c, 0, r[1] * a, u[1] * b, s[1] * c, 0, r[2] * a, u[2] * b, s[2] * c, 0, -at[0] * a, -at[1] * b, -at[2] * c, 1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, size, size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.sun.p);
    gl.uniformMatrix4fv(this.sun.u.uLight, false, m);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 3);
    for (const look of ["", "tile"]) { this.#draw(this.#static, "static", "faces", look); this.#draw(this.dynamic, "dynamic", "faces", look); }
    if (this.lay.count) {
      gl.useProgram(this.sunTile.p);
      gl.uniformMatrix4fv(this.sunTile.u.uLight, false, m);
      gl.bindVertexArray(this.lay.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.lay.count);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    return m;
  }

  // The matcap's matt half on the left and its shine on the right. Plain grey until it has loaded.
  #loadMatcap() {
    const gl = this.gl, tex = this.matcap = gl.createTexture(), image = new Image();
    const set = (...source) => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, ...source);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    };
    set(2, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([190, 190, 190, 255, 0, 0, 0, 255]));
    image.onload = () => {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      set(gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    };
    image.src = new URL("matcap.png", import.meta.url).href;
  }

  #program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i).name.replace("[0]", "");
      u[name] = gl.getUniformLocation(p, name);
    }
    if (u.uShown) { gl.useProgram(p); gl.uniform1i(u.uShown, 3); }   // a texture unit of its own
    return { p, u };
  }

  /** Add a mesh of a textured tile: corners of [position, normal, uv, tangent], and which layer of the maps it uses. */
  addTile(name, data, layer, glass = false) {
    const gl = this.gl, buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    this.meshes[name] = { faces: { buffer, count: data.length / 12 }, look: glass ? "glass" : "tile", layer };
  }

  /** The maps of all categories of tiles: for each kind of map a list of pictures of the same size. Returns what to give setWorld. */
  makeTileMaps(...maps) {
    const gl = this.gl, sharp = gl.getExtension("EXT_texture_filter_anisotropic");
    const kinds = [[gl.SRGB8_ALPHA8, gl.RGBA], [gl.RG8, gl.RG], [gl.R8, gl.RED], [gl.R8, gl.RED]];
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    return maps.map((list, i) => {
      const t = gl.createTexture(), { width, height } = list[0], [store, format] = kinds[i];
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 5, store, width, height, list.length);   // no smaller, or neighbors on the map run into each other
      list.forEach((image, k) => { gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, width, height, 1, format, gl.UNSIGNED_BYTE, image); image.close(); });
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (sharp) gl.texParameteri(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      return t;
    });
  }

  /** Let go of the maps of tiles that are not used any more. */
  dropTileMaps(maps) { for (const t of maps) this.gl.deleteTexture(t); }

  /**
   * The unchanging part of the world, and for each ground cell a grey shade (0-255) and whether it lies lower, by `drop`.
   * ground: squares of textured ground and floors, LAY numbers each, see Tiles.square(). covered: 1 for each cell where a tile lies, so no plain ground is drawn.
   * bare: no ground is drawn, as the tiles are the floor, and what is outside is black. maps: those of the tiles in it.
   */
  setWorld(batch, { shade, road, w, h, storeys }, drop, bare = false, maps = null, ground = [], covered = null) {
    const gl = this.gl;
    this.tileMaps = maps;
    this.tall = (storeys.length - 1) * 2;   // how far what stands on the ground may reach above a storey, in metres
    this.#static = batch;
    this.bare = bare;
    this.lay.count = ground.length / LAY;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lay.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ground), gl.STATIC_DRAW);
    this.#upload(batch, "static", gl.STATIC_DRAW);
    this.size = [w, h];
    gl.bindTexture(gl.TEXTURE_2D, this.cells);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const cells = new Uint8Array(w * h * 2);
    for (let c = 0; c < w * h; c++) { cells[c * 2] = shade[c]; cells[c * 2 + 1] = covered?.[c] ? 128 : road[c] * 255; }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, w, h, 0, gl.RG, gl.UNSIGNED_BYTE, cells);
    this.drop = drop;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }

  // part: "faces", or "edges" to draw the meshes as wire
  #upload(batch, group, usage, part = "faces") {
    const gl = this.gl;
    for (const [mesh, l] of Object.entries(batch.lists)) {
      const key = group + mesh;
      let b = this.#buffers.get(key);
      if (!b) {
        b = { vao: gl.createVertexArray(), buffer: gl.createBuffer(), size: 0 };
        this.#buffers.set(key, b);
        gl.bindVertexArray(b.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.meshes[mesh][part].buffer);
        const { look } = this.meshes[mesh], stride = look ? 48 : 24;
        for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, stride, i * 12); }
        if (look) { gl.enableVertexAttribArray(8); gl.vertexAttribPointer(8, 2, gl.FLOAT, false, 48, 24); gl.enableVertexAttribArray(9); gl.vertexAttribPointer(9, 4, gl.FLOAT, false, 48, 32); }
        gl.bindBuffer(gl.ARRAY_BUFFER, b.buffer);
        for (let i = 0; i < 6; i++) {
          gl.enableVertexAttribArray(2 + i);
          gl.vertexAttribPointer(2 + i, [3, 3, 3, 3, 4, 2][i], gl.FLOAT, false, STRIDE * 4, i < 5 ? i * 12 : 64);
          gl.vertexAttribDivisor(2 + i, 1);
        }
        gl.bindVertexArray(null);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, b.buffer);
      if (b.size < l.data.length) { gl.bufferData(gl.ARRAY_BUFFER, l.data, usage); b.size = l.data.length; }
      else gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.data, 0, l.n * STRIDE);
    }
  }

  // look: "tile" for textured tiles, "glass" for their panes, "" for the rest
  #draw(batch, group, part = "faces", look = null, layers = false) {
    const gl = this.gl;
    for (const [mesh, l] of Object.entries(batch.lists)) {
      const m = this.meshes[mesh];
      if (!l.n || (look !== null && look !== (m.look ?? ""))) continue;
      if (layers && look) gl.uniform1f(this.tile.u.uLayer, m.layer);
      gl.bindVertexArray(this.#buffers.get(group + mesh).vao);
      gl.drawArraysInstanced(part === "edges" ? gl.LINES : gl.TRIANGLES, 0, this.meshes[mesh][part].count, l.n);
    }
  }

  resize() {
    const c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  }

  // Two pictures to draw into, each a colour and a surface texture: the scene, and the walls in front of the player. They share their depth.
  #targets(w, h) {
    const gl = this.gl, old = this.#layers;
    if (old?.w === w && old.h === h) return old;
    const texture = (kind = gl.RGBA8) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, kind, w, h);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      return t;
    };
    if (old) { for (const l of old.list) { gl.deleteFramebuffer(l.fbo); l.textures.forEach(t => gl.deleteTexture(t)); } old.paints.forEach(p => gl.deleteFramebuffer(p)); gl.deleteTexture(old.depth); }
    const depth = texture(gl.DEPTH_COMPONENT24);
    const list = [0, 1].map(() => {
      const fbo = gl.createFramebuffer(), textures = [texture(), texture()];
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      return { fbo, textures };
    });
    const paints = list.map(({ textures: [color] }) => {   // the colors of each alone, to draw on while the depth is read
      const paint = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, paint);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
      return paint;
    });
    return this.#layers = { w, h, depth, list, paints };
  }

  /** @param view {egg: [x,y,z,half width] of the window in walls around the player, or null, grid, flashes: [x,y,z,power][], shocks: [x,y,z,radius,by how many metres it bends the light][], time,
   *  foot: walls that start lower than this don't hide the player, shown: for each group how much of it is to be seen, 0 to 255. All of it if left out,
 *  sun: {dir: towards it, strength: how dark shadows are, 0 for none, tint: color of the light,
   *  lamps: light for tiles in place of the matcap's, as the matcap colors walls by the way they face: {fill: from all around, key: from one side, from: towards it}, if any}} */
  render(camera, view) {
    const gl = this.gl, vp = camera.matrix(), { width: w, height: h } = this.canvas;
    const most = gl.getParameter(gl.MAX_TEXTURE_SIZE), scale = w * h <= 4e6 && 2 * Math.max(w, h) <= most ? 2 : 1;
    const { list: [scene, front], depth, paints } = this.#targets(w * scale, h * scale);
    this.#upload(this.dynamic, "dynamic", gl.DYNAMIC_DRAW);
    this.#upload(this.blood, "blood", gl.DYNAMIC_DRAW);
    if (this.sprites.n) { gl.bindBuffer(gl.ARRAY_BUFFER, this.swarm.buffer); gl.bufferData(gl.ARRAY_BUFFER, this.sprites.sorted(camera.fwd), gl.STREAM_DRAW); }
    const { sun } = view, light = sun.strength > 0 ? this.#castShadows(camera, sun.dir) : new Float32Array(16);

    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
    gl.viewport(0, 0, w * scale, h * scale);
    gl.clearBufferfv(gl.COLOR, 0, this.bare ? [0.01, 0.01, 0.01, 1] : [0.2, 0.2, 0.21, 1]);
    gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
    gl.clearBufferfv(gl.DEPTH, 0, [1]);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.shown);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const shown = view.shown ?? new Uint8Array([255]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, shown.length, 1, 0, gl.RED, gl.UNSIGNED_BYTE, shown);
    [this.matcap, this.cells, this.shadow].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    const flashes = new Float32Array(16);
    view.flashes.slice(-4).forEach((f, i) => flashes.set(f, i * 4));
    const common = ({ p, u }) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uVP, false, vp);
      gl.uniform1i(u.uMatcap, 0);
      gl.uniform3fv(u.uRight, camera.right);
      gl.uniform3fv(u.uUp, camera.up);
      gl.uniform4fv(u.uFlash, flashes);
      gl.uniform1i(u.uShadow, 2);
      if (u.uFoot) gl.uniform1f(u.uFoot, view.foot ?? -1);
      gl.uniformMatrix4fv(u.uLight, false, light);
      gl.uniform4f(u.uSun, ...sun.dir, sun.strength);
      gl.uniform3fv(u.uTint, sun.tint);
      return u;
    };
    const g = common(this.ground);
    gl.uniform1f(g.uZoom, camera.zoom);
    gl.uniform1i(g.uCells, 1);
    gl.uniform2fv(g.uSize, this.size);
    gl.uniform1f(g.uGrid, view.grid ? 1 : 0);
    const middle = camera.ground(camera.width / 2, camera.height / 2);
    gl.uniform2f(g.uCentre, middle[0], middle[1]);
    gl.uniform1f(g.uReach, camera.reach() + 2);
    gl.bindVertexArray(this.emptyVao);
    if (!this.bare) for (const z of [0, -this.drop]) { gl.uniform1f(g.uZ, z); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }

    const u = common(this.main);
    gl.uniform3fv(u.uFwd, camera.fwd);
    gl.uniform4fv(u.uEgg, view.egg ?? [0, 0, 0, 0]);
    gl.uniform1i(u.uGhost, 0);
    gl.uniform1f(u.uGrid, view.grid ? 1 : 0);
    gl.uniform1f(u.uZoom, camera.zoom);
    const all = (look, layers) => { this.#draw(this.#static, "static", "faces", look, layers); this.#draw(this.dynamic, "dynamic", "faces", look, layers); };
    all("");
    const tiled = !!this.tileMaps && (this.lay.count > 0 || [this.#static, this.dynamic].some(b => Object.entries(b.lists).some(([m, l]) => l.n && this.meshes[m].look)));
    if (tiled) {
      const s = this.lay.count ? common(this.groundTile) : null, t = common(this.tile);
      gl.uniform3fv(t.uFwd, camera.fwd);
      gl.uniform4fv(t.uEgg, view.egg ?? [0, 0, 0, 0]);
      gl.uniform1i(t.uGhost, 0);
      gl.uniform1f(t.uGrid, view.grid ? 1 : 0);
      gl.uniform1f(t.uZoom, camera.zoom);
      if (sun.lamps) { gl.uniform3fv(t.uFill, sun.lamps.fill); gl.uniform3fv(t.uKey, sun.lamps.key); gl.uniform3fv(t.uKeyFrom, sun.lamps.from); }
      else gl.uniform3f(t.uFill, 0, 0, 0), gl.uniform3f(t.uKey, 0, 0, 0);
      this.tileMaps.forEach((map, i) => { gl.activeTexture(gl.TEXTURE4 + i); gl.bindTexture(gl.TEXTURE_2D_ARRAY, map); });
      ["uAlbedo", "uBumps", "uRough", "uMetal"].forEach((n, i) => gl.uniform1i(t[n], 4 + i));
      all("tile", true);
      if (s) {
        gl.useProgram(this.groundTile.p);
        gl.uniform1i(s.uGhost, 0);
        gl.uniform3fv(s.uFwd, camera.fwd);
        gl.uniform4fv(s.uEgg, view.egg ?? [0, 0, 0, 0]);
        gl.uniform1f(s.uGrid, view.grid ? 1 : 0);
        gl.uniform1f(s.uZoom, camera.zoom);
        ["uAlbedo", "uBumps", "uRough", "uMetal"].forEach((n, i) => gl.uniform1i(s[n], 4 + i));
        gl.bindVertexArray(this.lay.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.lay.count);
      }
    }
    if (Object.values(this.decals.lists).some(l => l.n)) this.#drawDecals(common, camera, paints[0], scene, depth);
    this.#drawBlood(common, camera, view, 0);
    if (tiled) {
      gl.useProgram(this.tile.p);
      // Panes of glass go over what is behind them
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.NONE]);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.depthMask(false);
      all("glass", true);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    }
    if (this.sprites.n) this.#drawSprites(common, camera, paints[0], scene, depth, false);
    if (view.egg) {   // walls in front of the player: nearest surfaces only, so the window has no layers in it
      gl.bindFramebuffer(gl.FRAMEBUFFER, front.fbo);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
      gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
      gl.useProgram(this.main.p);
      gl.uniform1i(u.uGhost, 1);
      all("");   // with what is on those walls
      if (tiled) { gl.useProgram(this.tile.p); gl.uniform1i(this.tile.u.uGhost, 1); all("tile", true); }
      if (tiled && this.lay.count) {   // floors that come and go
        gl.useProgram(this.groundTile.p);
        gl.uniform1i(this.groundTile.u.uGhost, 1);
        gl.bindVertexArray(this.lay.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.lay.count);
      }
      this.#drawBlood(common, camera, view, 1);
      if (this.sprites.n) this.#drawSprites(common, camera, paints[1], front, depth, true);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.finish.p);
    [...scene.textures, ...front.textures].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    ["uColor", "uSurface", "uFrontColor", "uFrontSurface"].forEach((n, i) => gl.uniform1i(this.finish.u[n], i));
    gl.uniform1i(this.finish.u.uScale, scale);
    gl.uniform1i(this.finish.u.uFront, view.egg ? 1 : 0);
    const shocks = new Float32Array(16), px = w / camera.width;
    (view.shocks ?? []).slice(-4).forEach(([x, y, z, r, by], i) => { const [sx, sy] = camera.project([x, y, z]); shocks.set([sx * px, h - sy * px, r * camera.zoom * px, by * camera.zoom * px], i * 4); });
    gl.uniform4fv(this.finish.u.uShock, shocks);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (let i = 3; i >= 0; i--) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }   // they are drawn into next time
    if (Object.values(this.marked.lists).some(l => l.n)) this.#outlines(vp, camera, view.time ?? 0);
    gl.enable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
  }

  #drawDecals(common, camera, paint, scene, depth) {
    const gl = this.gl, u = common(this.decal), [across, up, into] = camera.spans();
    this.#upload(this.decals, "decals", gl.DYNAMIC_DRAW);
    gl.bindFramebuffer(gl.FRAMEBUFFER, paint);
    gl.disable(gl.DEPTH_TEST);
    [depth, scene.textures[1]].forEach((t, i) => { gl.activeTexture(gl.TEXTURE8 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.uniform1i(u.uDepth, 8);
    gl.uniform1i(u.uSurface, 9);
    gl.uniform3fv(u.uFocus, camera.focus);
    gl.uniform3fv(u.uAcross, across);
    gl.uniform3fv(u.uUpward, up);
    gl.uniform3fv(u.uInto, into);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    this.#draw(this.decals, "decals");
    gl.disable(gl.BLEND);
    for (const i of [1, 0]) { gl.activeTexture(gl.TEXTURE8 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
  }

  // Blood on walls goes over the colors only: it has no edges to draw lines round. ghost: 1 for that on the walls in front of the player
  #drawBlood(common, camera, view, ghost) {
    if (!Object.values(this.blood.lists).some(l => l.n)) return;
    const gl = this.gl, u = common(this.gore);
    gl.uniform3fv(u.uFwd, camera.fwd);
    gl.uniform4fv(u.uEgg, view.egg ?? [0, 0, 0, 0]);
    gl.uniform1i(u.uGhost, ghost);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.NONE]);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.depthMask(false);
    this.#draw(this.blood, "blood");
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  }

  // Fire, smoke, sparks and flying blood. In the scene they also wipe out the lines of what they hide: those are drawn by the alpha there.
  // over: on the walls in front of the player, whose alpha is how solid they are, and stays
  #drawSprites(common, camera, paint, layer, depth, over) {
    const gl = this.gl, u = common(this.sprite);
    gl.bindFramebuffer(gl.FRAMEBUFFER, paint);
    gl.disable(gl.DEPTH_TEST);
    [depth, layer.textures[1], this.billows].forEach((t, i) => { gl.activeTexture(gl.TEXTURE8 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    ["uDepth", "uSurface", "uBillows"].forEach((n, i) => gl.uniform1i(u[n], 8 + i));
    gl.uniform1i(u.uOver, over ? 1 : 0);
    gl.uniform3fv(u.uFwd, camera.fwd);
    gl.uniform3fv(u.uFocus, camera.focus);
    gl.uniform1f(u.uSpan, Math.hypot(...camera.spans()[2]));
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, over ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.swarm.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.sprites.n);
    gl.disable(gl.BLEND);
    for (const i of [1, 0]) { gl.activeTexture(gl.TEXTURE8 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.fbo);
  }

  /** Draw a batch as wire with black faces, so only the edges in view show. Returns ImageData of the camera's size in pixels. */
  wire(batch, camera, color) {
    const gl = this.gl, { width: w, height: h } = camera, fbo = [gl.createFramebuffer(), gl.createFramebuffer()], store = [];
    const buffer = (samples, format, point) => {
      const b = gl.createRenderbuffer();
      store.push(b);
      gl.bindRenderbuffer(gl.RENDERBUFFER, b);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, b);
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[1]);
    buffer(0, gl.RGBA8, gl.COLOR_ATTACHMENT0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[0]);
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    buffer(samples, gl.RGBA8, gl.COLOR_ATTACHMENT0);
    buffer(samples, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const { p, u } = this.line;
    gl.useProgram(p);
    gl.uniformMatrix4fv(u.uVP, false, camera.matrix());
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1, 2);
    for (const [part, rgb] of [["faces", [0, 0, 0]], ["edges", color]]) {
      this.#upload(batch, "wire " + part, gl.DYNAMIC_DRAW, part);
      gl.uniform3fv(u.uLine, rgb);
      this.#draw(batch, "wire " + part, part);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo[1]);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[1]);
    const rows = new Uint8Array(w * h * 4), image = new ImageData(w, h);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rows);
    for (let y = 0; y < h; y++) image.data.set(rows.subarray(y * w * 4, (y + 1) * w * 4), (h - 1 - y) * w * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    fbo.forEach(f => gl.deleteFramebuffer(f));
    store.forEach(b => gl.deleteRenderbuffer(b));
    return image;
  }

  #outlines(vp, camera, time) {
    const gl = this.gl, { width: w, height: h } = this.canvas;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.maskMap);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskFbo);
    if (this.maskSize[0] !== w || this.maskSize[1] !== h) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.maskMap, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskDraw);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.maskSamples);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, Math.min(8, gl.getParameter(gl.MAX_SAMPLES)), gl.RGBA8, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.maskSamples);
      this.maskSize = [w, h];
    }
    this.#upload(this.marked, "marked", gl.DYNAMIC_DRAW);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskDraw);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.mask.p);
    gl.uniformMatrix4fv(this.mask.u.uVP, false, vp);
    this.#draw(this.marked, "marked");
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.maskDraw);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.maskFbo);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.outline.p);
    gl.uniform1i(this.outline.u.uMask, 0);
    gl.uniform1f(this.outline.u.uWidth, Math.max(1, Math.round(w / this.canvas.clientWidth)));
    gl.uniform1f(this.outline.u.uTime, time);
    const [bottom, each] = bands(camera, w / camera.width);
    gl.uniform2f(this.outline.u.uBands, bottom % 1, each);
    gl.bindVertexArray(this.emptyVao);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
  }
}
