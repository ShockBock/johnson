// Textured tiles from assets/: .glb files that hold shape only, and one set of four maps for each category.

/** The meshes to draw in a .glb: {cell: index of the tile's cell, material, data: [x,y,z, nx,ny,nz, u,v, tx,ty,tz,tw] for each corner of each triangle}[]. */
export function readGlb(buffer) {
  const view = new DataView(buffer), length = view.getUint32(12, true), g = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, length))), bin = 28 + length;
  const read = i => {
    const a = g.accessors[i], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], at = bin + (g.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0);
    const Kind = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
    return { n, data: new Kind(buffer.slice(at, at + a.count * n * Kind.BYTES_PER_ELEMENT)) };
  };
  const out = [];
  g.nodes.filter(node => node.mesh != null && !node.name.includes(".collision")).forEach((node, cell) => {
    for (const p of g.meshes[node.mesh].primitives) {
      const parts = ["POSITION", "NORMAL", "TEXCOORD_0", "TANGENT"].map(k => read(p.attributes[k])), { data: index } = read(p.indices);
      const data = new Float32Array(index.length * 12);
      index.forEach((v, k) => { let at = k * 12; for (const { n, data: from } of parts) for (let c = 0; c < n; c++) data[at++] = from[v * n + c]; });
      out.push({ cell, material: g.materials[p.material].name, data });
    }
  });
  return out;
}

const fetched = async (url, how) => { const r = await fetch(url); if (!r.ok) throw new Error("Can't load " + url); return r[how](); };

/** Load categories of tiles, given the addresses of their .json files, into the renderer. Resolves to a Tiles. */
export async function loadTiles(renderer, urls) {
  const sets = await Promise.all(urls.map(async url => ({ url, info: await fetched(url, "json") })));
  const layers = Object.fromEntries(sets.map(({ url }, i) => [url.split("/").at(-1).replace(".json", ""), i]));
  const picture = async url => createImageBitmap(await fetched(url, "blob"), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const maps = await Promise.all(["albedo", "normal", "roughness", "metallic"].map(k => Promise.all(sets.map(({ url, info }) => picture(new URL(info.textures[k], url))))));
  const tiles = new Tiles(renderer, renderer.makeTileMaps(...maps));
  await Promise.all(sets.flatMap(({ url, info }) => Object.entries(info.assets).map(async ([name, a]) => {
    tiles.assets[name] = { ...a, parts: readGlb(await fetched(new URL(a.file, url), "arrayBuffer")).map(({ cell, material, data }) => {
      const mesh = `${name}.${cell}.${material}`, glass = material.endsWith("_glass");
      renderer.addTile(mesh, data, layers[material.replace("_glass", "")], glass);
      return { mesh, at: a.cells[cell], data, layer: layers[material.replace("_glass", "")], glass };
    }) };
  })));
  return tiles;
}

const TURNS = [[1, 0], [0, 1], [-1, 0], [0, -1]];   // cosine and sine of quarter turns

/** Is an asset a flat square, so that it can be drawn as ground that leans? */
const isSquare = a => a.cells.length === 1 && a.vertices[0] === 4;

export class Tiles {
  assets = {};
  constructor(renderer, maps) { this.renderer = renderer; this.maps = maps; }
  /** Is this a flat square? Then it goes in the list of ground, by square(). */
  isSquare(name) { return isSquare(this.assets[name]); }
  /** Add a flat square to a list of ground (see Renderer.setWorld): its cell, and the heights of its corners [north-west, north-east, south-west, south-east]. group: as in Batch. */
  square(list, name, i, j, heights, group = 0) {
    const a = this.assets[name], [{ data, layer }] = a.parts;
    a.uv ??= [-1, 1].flatMap(s => { for (let k = 0; ; k += 12) if (data[k] * s > 0 && data[k + 1] * s > 0) return [data[k + 6], data[k + 7]]; });   // of the south-west and north-east corner
    list.push(i, j, layer, ...a.uv, ...heights, 0, 0, 1, 1, group);
  }
  /** Put a tile with its first cell's middle at x, y, z, after some quarter turns to the left, and squeezed to a part of its height. */
  add(batch, name, x, y, z, turns, kind, tint = [1, 1, 1], tall = 1) {
    const [c, s] = TURNS[turns & 3];
    for (const { mesh, at: [a, b] } of this.assets[name].parts) batch.add(mesh, [c, s, 0], [-s, c, 0], [0, 0, tall], [x + c * a - s * b, y + s * a + c * b, z], tint, kind);
  }
}
