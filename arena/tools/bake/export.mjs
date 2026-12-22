// Writes the station models (chair, desk) as raw triangles for tools/bake/bake.py.
// usage: node tools/bake/export.mjs <out_dir>
import { writeFileSync } from 'node:fs';
import { chairGeos, deskGeos } from '../../src/tournament/station-geo.js';
const out = process.argv[2];
for (const d of [0, 1]) for (const [name, fn] of [['chair', chairGeos], ['desk', deskGeos]]) {
  const parts = fn(d);
  const meta = [];
  const chunks = [];
  for (const [key, g] of Object.entries(parts)) {
    const p = g.attributes.position.array;
    meta.push({ key, verts: p.length / 3 });
    chunks.push(Buffer.from(new Float32Array(p).buffer), Buffer.from(new Float32Array(g.attributes.normal.array).buffer));
  }
  writeFileSync(`${out}/${name}${d}.bin`, Buffer.concat(chunks));
  writeFileSync(`${out}/${name}${d}.json`, JSON.stringify(meta));
  console.log(name, d, meta.map((m) => `${m.key}:${m.verts}`).join(' '));
}
