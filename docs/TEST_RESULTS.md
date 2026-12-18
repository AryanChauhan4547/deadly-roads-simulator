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

## 2026-12-18 — Milestone 4a AI traffic fix
- `npm run typecheck` — PASS
- `npm run test:unit` — PASS, 16 files / 72 tests (4 new trafficNegotiation tests:
  follow-speed envelope, curve/gradient caps, keep-left, AI stops behind a
  stopped same-direction player without clipping or reversing away)
- `npm run build` — PASS
- Browser (Playwright Chromium + SwiftShader WebGL2, preview, Low preset):
  placed player head-on to oncoming AI; AI entered `reversing_to_bay`
  (bay-m5-a) and conflict cleared by t+20 s sim; AI-vs-AI negotiation on
  seg-main-02 also observed resolving. Screenshots `m4-traffic-*.png` (encounter shot shows oncoming AI + dispatcher
  'reversing to passing bay'). Menu load: zero console errors; the long
  SwiftShader QA run logged 25 console errors (not isolated; no page crash).
  Full `npm run test:e2e` suite not run for M4a — stated honestly.

## 2026-12-18 — Milestone 4b steering physics + 60 FPS lock + recovery dialog removal
- `npm run typecheck` — PASS
- `npm run test:unit` — PASS, 16 files / 73 tests (new heading-change
  steering regression + yaw-model sign/reverse/grip-cap assertions;
  frame-pacing tests verify 60 FPS render cap at 60/75/120/144 Hz)
- `npm run build` — PASS
- Browser (Playwright Chromium + SwiftShader, Low): before fix heading
  frozen at 8.6 deg under full lock; after fix right lock 8.6 -> 92.8 deg
  in 4 s at ~29 km/h, left lock 8.6 -> -42 deg, partial steer
  8.6 -> 32.8 deg in 1.6 s. Recovery modal absent. Zero console errors.
  Screenshot `m4b-steering-turn.png`. Headless FPS is CPU raster, not GPU;
  Mac 60 FPS unverified. Full E2E suite not run for M4b.

## Milestone 5 (2026-12-18)
AI cap 5 + side-pass-first negotiation; outer-damage-only (internal damage off, no speed effect); fleet GLBs regenerated Blender-grade parametric (not Blender-made, Blender unavailable); visual sky/foliage/terrain contrast pass; browser frame generation (async timewarp reprojection, Settings Off/Auto/On default Auto, honest rendered-vs-presented telemetry, not DLSS). Typecheck clean, 97/97 tests, fleet 150/150, build pass. Mac GPU FPS/frame-gen engagement unverified. Report: docs/graphics-overhaul/MILESTONE5_REPORT.md

M6 (2026-12-18): graphics/environment only — lighting/sky/fog, terrain splat slope fix + road shoulder apron, layered pines/props/delineators, Low/Medium preset lift. Report docs/graphics-overhaul/MILESTONE6_REPORT.md. Typecheck clean, 97/97 tests, build pass, SwiftShader draws 1094/verts 249017 (not GPU FPS), cab/mobile shots timed out headless, E2E not run, Mac GPU unverified.

## M7 defect fixes (2026-12-18)
See docs/graphics-overhaul/MILESTONE7_REPORT.md. Typecheck clean, 97/97 tests, build pass, browser QA zero errors, FPS badge real changing number. SwiftShader ≠ Mac GPU.
