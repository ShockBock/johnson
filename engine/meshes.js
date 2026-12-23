import { sub, cross, norm } from "./math.js";
// Flat-shaded primitives: {faces, edges}, triangles and lines as [x,y,z, nx,ny,nz] vertices. All but the sphere stand on z = 0 and reach z = 1.

function build(faces) {
  const out = [], edges = [], seen = new Set(), key = p => p.map(v => Math.round(v * 1e4)).join();
  for (const f of faces) {
    const n = norm(cross(sub(f[1], f[0]), sub(f[2], f[0])));
    for (let i = 1; i + 1 < f.length; i++) for (const p of [f[0], f[i], f[i + 1]]) out.push(...p, ...n);
    f.forEach((a, i) => {
      const b = f[(i + 1) % f.length], k = [key(a), key(b)].sort().join(" ");
      if (!seen.has(k)) { seen.add(k); edges.push(...a, 0, 0, 0, ...b, 0, 0, 0); }
    });
  }
  return { faces: new Float32Array(out), edges: new Float32Array(edges) };
}

function prism(sides, top) {
  const at = (i, r, z) => { const a = (i + 0.5) / sides * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r, z]; };
  const faces = [[], []];
  for (let i = 0; i < sides; i++) {
    faces.push([at(i, 0.5, 0), at(i + 1, 0.5, 0), at(i + 1, top, 1), at(i, top, 1)]);
    faces[0].push(at(i, top, 1));
    faces[1].unshift(at(i, 0.5, 0));
  }
  return build(faces);
}

function sphere() {
  const t = (1 + Math.sqrt(5)) / 2;
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const half = p => p.map(c => c / 2), mid = (a, b) => norm([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
  return build(f.flatMap(([a, b, c]) => {
    const [A, B, C] = [v[a], v[b], v[c]], ab = mid(A, B), bc = mid(B, C), ca = mid(C, A);
    return [[A, ab, ca], [B, bc, ab], [C, ca, bc], [ab, bc, ca]].map(tri => tri.map(half));
  }));
}

function ring(inner) {
  const faces = [], n = 36, at = (i, r) => [Math.cos(i / n * Math.PI * 2) * r, Math.sin(i / n * Math.PI * 2) * r, 0];
  for (let i = 0; i < n; i++) faces.push([at(i, 0.5), at(i + 1, 0.5), at(i + 1, inner), at(i, inner)]);
  return build(faces);
}

/** Two opposite quarters of a disc: the crash-test target mark, as geometry. */
function quarters() {
  const faces = [];
  for (const start of [0, Math.PI]) for (let i = 0; i < 4; i++) {
    const a = start + i * Math.PI / 8, b = a + Math.PI / 8;
    faces.push([[0, 0, 1], [Math.cos(a) / 2, Math.sin(a) / 2, 1], [Math.cos(b) / 2, Math.sin(b) / 2, 1]]);
  }
  return build(faces);
}

const c = (x, y, z) => [x - 0.5, y - 0.5, z];
export const MESHES = {
  cube: build([
    [c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1)], [c(0, 1, 0), c(1, 1, 0), c(1, 0, 0), c(0, 0, 0)],
    [c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1)], [c(1, 1, 0), c(0, 1, 0), c(0, 1, 1), c(1, 1, 1)],
    [c(0, 1, 0), c(0, 0, 0), c(0, 0, 1), c(0, 1, 1)], [c(1, 0, 0), c(1, 1, 0), c(1, 1, 1), c(1, 0, 1)]]),
  limb: prism(8, 0.39),    // tapers towards z = 1
  tube: prism(8, 0.5),
  sphere: sphere(),        // centred, diameter 1
  ring: ring(0.4),
  hoop: ring(0.488),
  quarters: quarters()
};
