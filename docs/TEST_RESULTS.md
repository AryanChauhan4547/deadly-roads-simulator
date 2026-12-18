# Test Results (actual runs only)

## 2026-12-17 — graphics/UI Milestone 1 (`muse/graphics-ui-overhaul`)
- `npm run typecheck` — PASS
- `npm run test:unit` — PASS, 7 files / 28 tests
- `npm run build` — PASS, PWA precache 154 entries / 7,877 KiB
- Browser smoke (headless Chromium + SwiftShader WebGL2, preview build):
  menu and cargo driving at 1280×720 and 390×844, zero console errors;
  screenshots in `graphics-overhaul/screenshots/`.
- `npm run test:e2e` — NOT RUN: Playwright Chromium download failed
  (CDN closed connection). Screenshots used chrome-headless-shell instead.

- Push to `origin/muse/graphics-ui-overhaul`: initially blocked (no GitHub credentials), then completed 2026-12-17 after Aryan authorized `gh auth login` as AryanChauhan4547 and `gh auth setup-git`. Remote branch verified at `5eb5175` before this documentation update.

## 2026-12-17 — Milestone 2 graphical fidelity overhaul
- `npm run typecheck` — PASS
- `npm run test:unit` — PASS, 7 files / 28 tests
- `npm run build` — PASS
- Browser (headless chrome-headless-shell + SwiftShader WebGL2, preview):
  menu, cargo chase 1280×720, cab view, bus passenger chase, mobile
  390×844 cargo — zero console/page errors after fixes for terrain splat
  plugin init crash, solid window seals blocking cab view, and SSAO
  rebinding to mirror RTT cameras. Screenshots `m2-*.png`.
- `npm run test:e2e` — NOT RUN: Playwright Chromium download still blocked
  (CDN failure); screenshots via @puppeteer/browsers chrome-headless-shell.

## 2026-12-18 — Milestone 3 fleet/UI/environment/AAA components
- `python3 tools/fleet/generate_fleet.py` — 150 GLBs generated (50/50/50), deterministic (byte-identical regeneration verified by md5)
- `node scripts/validate-fleet.mjs` — PASS: 150/150 GLBs parse, unique ids/names/paths, wheel nodes + bbox vs catalog OK, 35.03 MB total
- `@gltf-transform/cli validate` on sample crane GLB — clean ("No hints found") after bufferView target fix
- `npm run typecheck` — PASS
- `npm run test:unit` — PASS, 9 files / 37 tests (incl. fleetSpec conversion for all 150, GLB loader on real truck/bus/tractor models)
- `npm run build` — PASS; PWA precache 186 entries / 8.4 MB, fleet GLBs excluded from precache (lazy-loaded)
- Browser (Playwright Chromium + SwiftShader WebGL2, preview, High preset): menu, garage fleet browser (152 vehicles), tractor preview/drive, photo mode, bus preview/drive/cabin, desktop driving, mobile menu — zero console/page errors. Screenshots `m3-*.png`. Defect found+fixed: GLB solid body blocked cab view (now hidden in interior camera modes).
- Playwright Chromium download now succeeds in this VM (chromium-1259 installed); full `npm run test:e2e` suite still not run for M3 — screenshot QA script used instead, reported honestly.
