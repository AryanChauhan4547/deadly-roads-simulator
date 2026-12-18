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

## 2026-12-18 — graded ford water

- Strict TypeScript: passed. `npm run test:unit -- --maxWorkers=2`: 54/54 passed, 13 files. The new surface checks raycast the **actual rendered Babylon mesh** at both authored fords and compare the hit to physics-query elevation, at multiple longitudinal and lateral offsets. Depth ramps, dry banks, airborne immersion and measured resistance also have regression checks.
- Production Chromium/SwiftShader + Havok smoke: entering the first ford produced 0.4098 m immersion and a visible 41 cm HUD value; the dry depot showed no water metric. This is functional evidence only, not a photorealism or GPU-FPS result.
