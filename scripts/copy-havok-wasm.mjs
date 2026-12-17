import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

const candidates = [
  resolve(projectRoot, 'node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm'),
  resolve(projectRoot, 'node_modules/@babylonjs/havok/lib/umd/HavokPhysics.wasm'),
];

const targetPath = resolve(projectRoot, 'public/wasm/HavokPhysics.wasm');

export function copyHavokWasm() {
  const sourcePath = candidates.find((p) => existsSync(p));
  if (!sourcePath) {
    console.warn('[copy-havok-wasm] HavokPhysics.wasm not found in node_modules yet; skipping.');
    return false;
  }
  mkdirSync(dirname(targetPath), { recursive: true });
  copyFileSync(sourcePath, targetPath);
  console.log(`[copy-havok-wasm] Copied ${sourcePath} -> ${targetPath}`);
  return true;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  copyHavokWasm();
}
