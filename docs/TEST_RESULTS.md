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
