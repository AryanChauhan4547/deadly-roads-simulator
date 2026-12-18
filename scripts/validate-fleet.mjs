#!/usr/bin/env node
// Validates the generated fleet: 50 trucks + 50 buses + 50 tractors,
// every GLB parses, wheel nodes present, bbox roughly matches catalog,
// embedded PBR textures + glass/emissive materials present, size stats.
// Handles KHR_mesh_quantization payloads (int16 positions dequantized
// by node scale/translation) and shared wheel meshes.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(readFileSync(join(root, 'public/models/catalog.json'), 'utf8'));
const vehicles = catalog.vehicles;
let errors = 0;
let warnings = 0;
const fail = (m) => { console.error('FAIL', m); errors++; };
const warn = (m) => { console.warn('WARN', m); warnings++; };

const counts = { truck: 0, bus: 0, tractor: 0 };
const ids = new Set(), names = new Set(), paths = new Set();
const stats = {
  truck: { bytes: 0, tris: 0, maxBytes: 0, maxTris: 0 },
  bus: { bytes: 0, tris: 0, maxBytes: 0, maxTris: 0 },
  tractor: { bytes: 0, tris: 0, maxBytes: 0, maxTris: 0 },
};
let totalBytes = 0, totalTris = 0, over400 = 0;

for (const v of vehicles) {
  counts[v.category]++;
  if (ids.has(v.id)) fail(`duplicate id ${v.id}`); ids.add(v.id);
  if (names.has(v.name)) fail(`duplicate name ${v.name}`); names.add(v.name);
  if (paths.has(v.modelPath)) fail(`duplicate path ${v.modelPath}`); paths.add(v.modelPath);
  const file = join(root, 'public', v.modelPath);
  if (!existsSync(file)) { fail(`missing ${v.modelPath}`); continue; }
  const buf = readFileSync(file);
  totalBytes += buf.length;
  if (buf.length > 400 * 1024) over400++;
  if (buf.length > 460 * 1024) fail(`${v.id}: ${(buf.length / 1024).toFixed(0)} KB exceeds 460 KB hard cap`);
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
  // Materials / textures (Milestone 5 quality bar)
  const matNames = (gltf.materials ?? []).map((m) => m.name);
  const openStation = v.category === 'tractor' &&
    ['orchard-narrow', 'vintage', 'compact', 'vineyard'].includes(v.archetype);
  const requiredMats = ['paint', 'accent', 'tyre', 'rim', 'light_head', 'light_tail',
    ...(openStation ? [] : ['glass'])];
  for (const required of requiredMats) {
    if (!matNames.includes(required)) fail(`${v.id}: missing material ${required}`);
  }
  const glass = gltf.materials[matNames.indexOf('glass')];
  if (glass && glass.alphaMode !== 'BLEND') fail(`${v.id}: glass is not alpha-blended`);
  const head = gltf.materials[matNames.indexOf('light_head')];
  if (head && !head.emissiveFactor) fail(`${v.id}: light_head has no emissiveFactor`);
  if (!gltf.images || gltf.images.length < 3) fail(`${v.id}: fewer than 3 embedded textures`);
  const paint = gltf.materials[matNames.indexOf('paint')];
  if (paint && !paint.pbrMetallicRoughness?.baseColorTexture) {
    fail(`${v.id}: paint has no albedo texture`);
  }
  // bbox from POSITION accessor min/max + node scale/translation
  // (quantized positions: world = min/max * scale + translation)
  let min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  let modelTris = 0;
  for (const node of gltf.nodes) {
    if (node.mesh === undefined) continue;
    const t = node.translation ?? [0, 0, 0];
    const s = node.scale ?? [1, 1, 1];
    for (const prim of gltf.meshes[node.mesh].primitives) {
      const acc = gltf.accessors[prim.attributes.POSITION];
      modelTris += gltf.accessors[prim.indices].count / 3;
      if (!prim.attributes.NORMAL) fail(`${v.id}: primitive without NORMAL`);
      for (let i = 0; i < 3; i++) {
        const lo = acc.min[i] * s[i] + t[i];
        const hi = acc.max[i] * s[i] + t[i];
        min[i] = Math.min(min[i], lo, hi);
        max[i] = Math.max(max[i], lo, hi);
      }
    }
  }
  totalTris += modelTris;
  const st = stats[v.category];
  st.bytes += buf.length; st.tris += modelTris;
  st.maxBytes = Math.max(st.maxBytes, buf.length);
  st.maxTris = Math.max(st.maxTris, modelTris);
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
if (over400 > 0) warn(`${over400} model(s) over the 400 KB target`);
console.log(`Fleet: ${vehicles.length} vehicles (truck ${counts.truck}, bus ${counts.bus}, tractor ${counts.tractor})`);
console.log(`Unique ids/names/paths: ${ids.size}/${names.size}/${paths.size}`);
for (const [cat, st] of Object.entries(stats)) {
  console.log(`  ${cat}: avg ${(st.bytes / 50 / 1024).toFixed(0)} KB/model (max ${(st.maxBytes / 1024).toFixed(0)} KB), ` +
    `avg ${Math.round(st.tris / 50).toLocaleString()} tris (max ${Math.round(st.maxTris).toLocaleString()})`);
}
console.log(`Total GLB size: ${(totalBytes / 1e6).toFixed(2)} MB, avg ${(totalBytes / vehicles.length / 1024).toFixed(0)} KB/model, ` +
  `total tris ${Math.round(totalTris).toLocaleString()}, ${over400} over 400 KB`);
if (errors) { console.error(`${errors} validation error(s)`); process.exit(1); }
console.log(`Fleet validation: 150/150 GLBs parse, wheel nodes + bbox + materials/textures OK (${warnings} warning(s))`);
