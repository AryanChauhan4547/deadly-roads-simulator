#!/usr/bin/env node
// Validates the generated fleet: 50 trucks + 50 buses + 50 tractors,
// every GLB parses, wheel nodes present, bbox roughly matches catalog.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(readFileSync(join(root, 'public/models/catalog.json'), 'utf8'));
const vehicles = catalog.vehicles;
let errors = 0;
const fail = (m) => { console.error('FAIL', m); errors++; };

const counts = { truck: 0, bus: 0, tractor: 0 };
const ids = new Set(), names = new Set(), paths = new Set();
let totalBytes = 0, totalTris = 0;

for (const v of vehicles) {
  counts[v.category]++;
  if (ids.has(v.id)) fail(`duplicate id ${v.id}`); ids.add(v.id);
  if (names.has(v.name)) fail(`duplicate name ${v.name}`); names.add(v.name);
  if (paths.has(v.modelPath)) fail(`duplicate path ${v.modelPath}`); paths.add(v.modelPath);
  const file = join(root, 'public', v.modelPath);
  if (!existsSync(file)) { fail(`missing ${v.modelPath}`); continue; }
  const buf = readFileSync(file);
  totalBytes += buf.length;
  if (buf.readUInt32LE(0) !== 0x46546c67) { fail(`${v.id}: bad GLB magic`); continue; }
  if (buf.readUInt32LE(4) !== 2) fail(`${v.id}: GLB version != 2`);
  if (buf.readUInt32LE(8) !== buf.length) fail(`${v.id}: GLB length mismatch`);
  const jsonLen = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== 0x4e4f534a) { fail(`${v.id}: first chunk not JSON`); continue; }
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const nodeNames = gltf.nodes.map((n) => n.name);
  if (!nodeNames.includes('body')) fail(`${v.id}: no body node`);
  v.axles.forEach((ax, ai) => {
    for (const side of ['L', 'R']) {
      if (!nodeNames.includes(`wheel_a${ai}_${side}`)) fail(`${v.id}: missing wheel_a${ai}_${side}`);
    }
  });
  // bbox from POSITION accessor min/max + node translation
  let min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (const node of gltf.nodes) {
    if (node.mesh === undefined) continue;
    const t = node.translation ?? [0, 0, 0];
    for (const prim of gltf.meshes[node.mesh].primitives) {
      const acc = gltf.accessors[prim.attributes.POSITION];
      totalTris += gltf.accessors[prim.indices].count / 3;
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], acc.min[i] + t[i]);
        max[i] = Math.max(max[i], acc.max[i] + t[i]);
      }
    }
  }
  const dims = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  // width allows mirrors/loader bucket; length allows bucket/backhoe; height allows stack/canopy
  if (dims[2] < v.lengthM * 0.92 || dims[2] > v.lengthM * 1.45) fail(`${v.id}: length bbox ${dims[2].toFixed(2)} vs catalog ${v.lengthM}`);
  if (dims[0] < v.widthM * 0.85 || dims[0] > v.widthM * (v.archetype === 'crane' ? 1.65 : 1.5)) fail(`${v.id}: width bbox ${dims[0].toFixed(2)} vs catalog ${v.widthM}`);
  if (dims[1] < v.heightM * 0.8 || dims[1] > v.heightM * 1.25) fail(`${v.id}: height bbox ${dims[1].toFixed(2)} vs catalog ${v.heightM}`);
  if (min[1] < -0.15) fail(`${v.id}: geometry below ground ${min[1].toFixed(2)}`);
}

for (const [cat, n] of Object.entries(counts)) {
  if (n !== 50) fail(`${cat} count ${n} != 50`);
}
console.log(`Fleet: ${vehicles.length} vehicles (truck ${counts.truck}, bus ${counts.bus}, tractor ${counts.tractor})`);
console.log(`Unique ids/names/paths: ${ids.size}/${names.size}/${paths.size}`);
console.log(`Total GLB size: ${(totalBytes / 1e6).toFixed(2)} MB, avg ${(totalBytes / vehicles.length / 1024).toFixed(0)} KB/model, total tris ${Math.round(totalTris).toLocaleString()}`);
if (errors) { console.error(`${errors} validation error(s)`); process.exit(1); }
console.log('Fleet validation: 150/150 GLBs parse, wheel nodes + bbox OK');
