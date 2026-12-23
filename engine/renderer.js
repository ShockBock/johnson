import { MESHES } from "./meshes.js";
import { norm, cross, dot } from "./math.js";

const STRIDE = 16;   // floats per instance: 3x4 matrix by columns, colour, kind
export const KIND = { solid: 0, boxed: 1, wall: 2, wallX: 2.25, wallY: 2.5, post: 2.75, cross: 2.875, glow: 3 };   // all but solid and glow get drawn edges; only walls fade and cut

/** A growable list of instances for each mesh. */
export class Batch {
  lists = {};
  clear() { for (const l of Object.values(this.lists)) l.n = 0; }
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
    d[i + 12] = color[0]; d[i + 13] = color[1]; d[i + 14] = color[2]; d[i + 15] = kind;
  }
  /** Axis-aligned box from corner to corner. */
  box(x0, y0, z0, x1, y1, z1, color, kind = KIND.boxed) {
    this.add("cube", [x1 - x0, 0, 0], [0, y1 - y0, 0], [0, 0, z1 - z0], [(x0 + x1) / 2, (y0 + y1) / 2, z0], color, kind);
  }
}

const LIGHTING = `
uniform vec3 uSun; uniform highp sampler2DShadow uShadow; uniform mat4 uLightVP; uniform float uTexel; uniform vec4 uFlash[4];
vec3 light(vec3 base, vec3 n, vec3 w) {
  float sun = max(dot(n, uSun), 0.0);
  if (sun > 0.0) {
    vec3 s = (uLightVP * vec4(w + n * 0.03, 1.0)).xyz * 0.5 + 0.5;
    float lit = 0.0;
    for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) lit += texture(uShadow, vec3(s.xy + (vec2(x, y) - 0.5) * uTexel, s.z - 0.0006));
    sun *= all(lessThan(abs(s.xy - 0.5), vec2(0.5))) ? lit * 0.25 : 1.0;
  }
  float sky = 0.46 + 0.10 * n.z + 0.03 * n.x - 0.05 * n.y;
  vec3 c = base * (vec3(0.93, 0.97, 1.05) * sky + vec3(1.02, 1.0, 0.96) * 0.62 * sun);
  for (int i = 0; i < 4; i++) {
    vec3 d = uFlash[i].xyz - w; float r = length(d);
    c += base * uFlash[i].w * (0.35 + 0.65 * max(dot(n, d / max(r, 0.01)), 0.0)) / (1.0 + r * r * 0.35);
  }
  return c;
}`;

const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 iX; layout(location=3) in vec3 iY; layout(location=4) in vec3 iZ; layout(location=5) in vec3 iO;
layout(location=6) in vec4 iColor;
uniform mat4 uVP; uniform float uCutHeight; uniform vec4 uEgg; uniform highp int uGhost; uniform vec3 uFwd;
out vec3 vNormal, vWorld, vLocal, vScale, vColor; flat out float vKind, vFront;
void main() {
  vec3 p = aPos;
  vWorld = iO + iX * p.x + iY * p.y + iZ * p.z;
  gl_Position = vec4(0.0);
  vec3 s2 = vec3(dot(iX, iX), dot(iY, iY), dot(iZ, iZ));
  vScale = sqrt(s2);
  bool wall = iColor.a >= 2.0 && iColor.a < 3.0;
  if (wall && uCutHeight < 50.0) {
    if (iO.z >= uCutHeight) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }   // sits wholly above the cut
    vScale.z = min(vScale.z, uCutHeight - iO.z);
    vWorld.z = min(vWorld.z, uCutHeight);
  }
  vNormal = iX * (aNormal.x / s2.x) + iY * (aNormal.y / s2.y) + iZ * (aNormal.z / s2.z);
  vLocal = p + vec3(0.5, 0.5, 0.0); vColor = iColor.rgb; vKind = iColor.a;
  // Does this piece of wall stand between the camera and the player? Whole pieces count, by the line they run along, as in Fallout.
  vFront = 0.0;
  if (wall && uEgg.w > 0.0) {
    vec2 far = iO.xy + 0.5 * vec2(iX.x, iY.y), in_ = smoothstep(-0.3, -0.05, uEgg.xy - far);
    vFront = iColor.a == 2.25 ? in_.y : iColor.a == 2.5 ? in_.x : iColor.a == 2.75 ? min(in_.x, in_.y) : iColor.a == 2.875 ? max(in_.x, in_.y)
      : smoothstep(0.0, 0.3, dot(uEgg.xy - iO.xy, normalize(uFwd.xy)));
  }
  gl_Position = (vFront > 0.0) == (uGhost == 1) ? uVP * vec4(vWorld, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vNormal, vWorld, vLocal, vScale, vColor; flat in float vKind; out vec4 o;
flat in float vFront; uniform highp int uGhost; uniform vec3 uRight, uUp; uniform vec4 uEgg; uniform float uZoom;
${LIGHTING}
// How solid the wall is here: a flat window on the screen around the player, clear in the middle and fading evenly to its rim.
// The proportions are those of Fallout's own mask, 129 x 98 pixels. uEgg.w is half its width in metres.
float solid() {
  vec3 d = vWorld - uEgg.xyz;
  vec2 p = vec2(dot(d, uRight), dot(d, uUp) - 0.75) / uEgg.w + 1e-5;
  float clear = length(p / vec2(0.64, 0.65)), rim = length(p / vec2(1.0, 0.76));
  if (rim >= 1.0) return 1.0;
  return clear <= 1.0 ? 0.0 : (1.0 - 1.0 / clear) / (1.0 / rim - 1.0 / clear);
}
void main() {
  float a = uGhost == 1 ? mix(1.0, solid(), vFront) : 1.0;
  if (vKind == 3.0) { o = vec4(vColor, 1.0); return; }
  vec3 n = normalize(vNormal), c = vColor;
  if (vKind > 0.5) {   // edge lines, one pixel or 1.2 cm, whichever is wider
    vec3 e = min(vLocal, 1.0 - vLocal) * vScale + step(0.5, abs(n)) * 9.0;
    if (vWorld.z < 0.02) e.z = 9.0;
    float d = min(e.x, min(e.y, e.z)), w = max(0.012, 1.1 / uZoom);
    c *= 1.0 - 0.38 * (1.0 - smoothstep(w * 0.5, w, d)) * smoothstep(8.0, 26.0, uZoom);
  }
  o = vec4(light(c, n, vWorld), a);
}`;

const GROUND_VS = `#version 300 es
uniform mat4 uVP; uniform vec2 uCentre; uniform float uReach; out vec3 vWorld;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vWorld = vec3(uCentre + q * uReach, 0.0);
  gl_Position = uVP * vec4(vWorld, 1.0);
}`;

const GROUND_FS = `#version 300 es
precision highp float;
in vec3 vWorld; out vec4 o;
uniform sampler2D uCells; uniform vec2 uSize; uniform float uGrid, uZoom;
${LIGHTING}
float lines(vec2 p, float step_, float w) {
  vec2 d = abs(fract(p / step_ + 0.5) - 0.5) * step_;
  vec2 l = 1.0 - smoothstep(w * 0.5, w * 0.5 + 0.8 / uZoom, d);
  return max(l.x, l.y);
}
void main() {
  bool inside = all(greaterThanEqual(vWorld.xy, vec2(0.0))) && all(lessThan(vWorld.xy, uSize));
  float s = inside ? texelFetch(uCells, ivec2(vWorld.xy), 0).r : 0.30;
  vec3 c = vec3(s);
  if (inside) {
    c *= 1.0 - 0.17 * uGrid * lines(vWorld.xy, 1.0, 0.012) * smoothstep(9.0, 30.0, uZoom);
    c *= 1.0 - 0.13 * uGrid * lines(vWorld.xy, 10.0, 0.05);
  }
  o = vec4(light(c, vec3(0.0, 0.0, 1.0), vWorld), 1.0);
}`;

// Outlines: the marked bodies are drawn flat into a mask, then every pixel just outside the mask takes its colour, with slow
// bands of brightness rolling down the screen as Fallout 2's cycling outline colours did.
const MASK_FS = `#version 300 es
precision highp float;
in vec3 vColor; out vec4 o;
void main() { o = vec4(vColor, 1.0); }`;

const FULL_VS = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;

const OUTLINE_FS = `#version 300 es
precision highp float;
uniform sampler2D uMask; uniform float uWidth, uTime; out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), size = textureSize(uMask, 0);
  if (texelFetch(uMask, p, 0).a > 0.5) discard;
  int w = int(uWidth);
  vec4 n = vec4(0.0);
  for (int x = -w; x <= w; x++) for (int y = -w; y <= w; y++) {
    if (abs(x) + abs(y) > w) continue;
    vec4 m = texelFetch(uMask, clamp(p + ivec2(x, y), ivec2(0), size - 1), 0);
    if (m.a > n.a) n = m;
  }
  if (n.a < 0.5) discard;
  float wave = 0.5 + 0.5 * sin(6.2831853 * (-gl_FragCoord.y / uWidth / 46.0 - uTime * 0.7));
  float beat = 0.88 + 0.12 * sin(uTime * 5.0);
  o = vec4(mix(n.rgb * 0.5, mix(n.rgb, vec3(1.0), 0.28), wave * wave) * beat, 1.0);
}`;

const DEPTH_FS = `#version 300 es
precision highp float;
void main() {}`;

export class Renderer {
  sun = norm([0.42, -0.62, 1.0]);
  dynamic = new Batch();
  marked = new Batch();   // bodies to outline, each in its outline colour
  #static = null;
  #buffers = new Map();

  constructor(canvas) {
    const gl = this.gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL2 is not available in this browser.");
    this.canvas = canvas;
    this.main = this.#program(VS, FS);
    this.ground = this.#program(GROUND_VS, GROUND_FS);
    this.depth = this.#program(VS, DEPTH_FS);
    this.mask = this.#program(VS, MASK_FS);
    this.outline = this.#program(FULL_VS, OUTLINE_FS);
    this.maskMap = gl.createTexture();
    this.maskFbo = gl.createFramebuffer();
    this.maskSize = [0, 0];
    this.meshes = {};
    for (const [name, data] of Object.entries(MESHES)) {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      this.meshes[name] = { buffer, count: data.length / 6 };
    }
    this.emptyVao = gl.createVertexArray();
    this.shadowSize = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE));
    this.shadowMap = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMap);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, this.shadowSize, this.shadowSize);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowMap, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.cells = gl.createTexture();
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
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
    return { p, u };
  }

  /** The unchanging part of the world, and a grey shade (0-255) for each ground cell. */
  setWorld(batch, shades, w, h) {
    const gl = this.gl;
    this.#static = batch;
    this.#upload(batch, "static", gl.STATIC_DRAW);
    this.size = [w, h];
    gl.bindTexture(gl.TEXTURE_2D, this.cells);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, shades);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }

  #upload(batch, group, usage) {
    const gl = this.gl;
    for (const [mesh, l] of Object.entries(batch.lists)) {
      const key = group + mesh;
      let b = this.#buffers.get(key);
      if (!b) {
        b = { vao: gl.createVertexArray(), buffer: gl.createBuffer(), size: 0 };
        this.#buffers.set(key, b);
        gl.bindVertexArray(b.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.meshes[mesh].buffer);
        for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); }
        gl.bindBuffer(gl.ARRAY_BUFFER, b.buffer);
        for (let i = 0; i < 5; i++) {
          gl.enableVertexAttribArray(2 + i);
          gl.vertexAttribPointer(2 + i, i < 4 ? 3 : 4, gl.FLOAT, false, STRIDE * 4, i * 12);
          gl.vertexAttribDivisor(2 + i, 1);
        }
        gl.bindVertexArray(null);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, b.buffer);
      if (b.size < l.data.length) { gl.bufferData(gl.ARRAY_BUFFER, l.data, usage); b.size = l.data.length; }
      else gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.data, 0, l.n * STRIDE);
    }
  }

  #draw(batch, group) {
    const gl = this.gl;
    for (const [mesh, l] of Object.entries(batch.lists)) {
      if (!l.n) continue;
      gl.bindVertexArray(this.#buffers.get(group + mesh).vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.meshes[mesh].count, l.n);
    }
  }

  #lightMatrix(camera) {
    const z = this.sun, x = norm(cross([0, 0, 1], z)), y = cross(z, x);
    const r = Math.min(camera.reach() + 3, 110), texel = 2 * r / this.shadowSize;
    const snap = a => Math.round(dot(camera.focus, a) / texel) * texel;   // whole texels, so shadows don't crawl
    const cx = snap(x), cy = snap(y), cz = dot(camera.focus, z), s = 1 / r, d = -1 / 200;
    return new Float32Array([x[0] * s, y[0] * s, z[0] * d, 0, x[1] * s, y[1] * s, z[1] * d, 0, x[2] * s, y[2] * s, z[2] * d, 0, -cx * s, -cy * s, -cz * d, 1]);
  }

  resize() {
    const c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  }

  /** @param view {egg: [x,y,z,half width] of the window in walls around the player, or null, cutHeight, grid, flashes: [x,y,z,power][], time} */
  render(camera, view) {
    const gl = this.gl, vp = camera.matrix(), lightVP = this.#lightMatrix(camera), cut = view.cutHeight ?? 99;
    this.#upload(this.dynamic, "dynamic", gl.DYNAMIC_DRAW);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depth.p);
    gl.uniformMatrix4fv(this.depth.u.uVP, false, lightVP);
    gl.uniform1f(this.depth.u.uCutHeight, cut);
    this.#draw(this.#static, "static");
    this.#draw(this.dynamic, "dynamic");

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.2, 0.2, 0.21, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMap);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.cells);
    gl.activeTexture(gl.TEXTURE0);
    const flashes = new Float32Array(16);
    view.flashes.slice(-4).forEach((f, i) => flashes.set(f, i * 4));
    const common = ({ p, u }) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uVP, false, vp);
      gl.uniformMatrix4fv(u.uLightVP, false, lightVP);
      gl.uniform3fv(u.uSun, this.sun);
      gl.uniform1i(u.uShadow, 0);
      gl.uniform1f(u.uTexel, 1 / this.shadowSize);
      gl.uniform4fv(u.uFlash, flashes);
      gl.uniform1f(u.uZoom, camera.zoom);
      return u;
    };
    const u = common(this.main);
    gl.uniform1f(u.uCutHeight, cut);
    gl.uniform3fv(u.uRight, camera.right);
    gl.uniform3fv(u.uUp, camera.up);
    gl.uniform3fv(u.uFwd, camera.fwd);
    gl.uniform4fv(u.uEgg, view.egg ?? [0, 0, 0, 0]);
    gl.uniform1i(u.uGhost, 0);
    this.#draw(this.#static, "static");
    this.#draw(this.dynamic, "dynamic");

    const g = common(this.ground);
    gl.uniform1i(g.uCells, 1);
    gl.uniform2fv(g.uSize, this.size);
    gl.uniform1f(g.uGrid, view.grid ? 1 : 0);
    gl.uniform2f(g.uCentre, camera.focus[0], camera.focus[1]);
    gl.uniform1f(g.uReach, camera.reach() + 2);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (view.egg) {   // walls in front of the player: nearest surfaces only, so the window has no layers in it
      gl.useProgram(this.main.p);
      gl.uniform1i(u.uGhost, 1);
      gl.colorMask(false, false, false, false);
      this.#draw(this.#static, "static");
      gl.colorMask(true, true, true, true);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this.#draw(this.#static, "static");
      gl.disable(gl.BLEND);
    }
    if (Object.values(this.marked.lists).some(l => l.n)) this.#outlines(vp, view.time ?? 0);
    gl.bindVertexArray(null);
  }

  #outlines(vp, time) {
    const gl = this.gl, { width: w, height: h } = this.canvas;
    gl.bindTexture(gl.TEXTURE_2D, this.maskMap);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskFbo);
    if (this.maskSize[0] !== w || this.maskSize[1] !== h) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.maskMap, 0);
      this.maskSize = [w, h];
    }
    this.#upload(this.marked, "marked", gl.DYNAMIC_DRAW);
    gl.disable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.mask.p);
    gl.uniformMatrix4fv(this.mask.u.uVP, false, vp);
    gl.uniform1f(this.mask.u.uCutHeight, 99);
    this.#draw(this.marked, "marked");
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.outline.p);
    gl.uniform1i(this.outline.u.uMask, 0);
    gl.uniform1f(this.outline.u.uWidth, Math.max(1, Math.round(w / this.canvas.clientWidth)));
    gl.uniform1f(this.outline.u.uTime, time);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
  }
}
