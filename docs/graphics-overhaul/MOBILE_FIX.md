# Mobile Fix — iPhone 17 (2026-12-19)
Aryan: not mobile-optimized, gas/brake not moving, no steering/controller options, not fullscreen, FPS very low.

## Root causes
- iPhone UA was not detected as mobile: fresh saves started High; old saves persisted High/Ultra/Cinematic on phone.
- Touch used pointer events only (unreliable iOS Safari), no multi-touch ownership; PARK ON made GAS feel dead.
- HUD covered most of phone screen (quick actions, cargo feed, full cluster).
- Canvas 100vh (Safari chrome letterbox), no fullscreen button/landscape hint.

## Fixes
- isMobileDevice() (iPhone/Android/iPadOS-touch-Mac); phones start Low (shadows+ACES+sharpen kept, DPR cap 1, no SSAO/SSR/bloom/mirrors, vegetation 0.25, particles 0.3); one-time downgrade of persisted High+ saves on phones; adaptive governor + dynamic resolution + frame-gen Auto remain.
- Touch: pointer + touch events, per-touch ownership (GAS+steer together), GAS auto-releases PARK, big targets, context-menu/callout suppressed, touch-action none.
- Steering options in Settings: Buttons / Slider / Wheel, left-handed swap, sensitivity/deadzone (existing), tilt (existing), gamepad status + mapping text (left stick, RT/LT).
- Fullscreen: ⛶ FULL button (Fullscreen API + orientation lock where supported); iPhone Safari has no element fullscreen — 100dvh/safe-area fill + Add to Home Screen guidance in Settings; portrait rotate hint.
- Mobile HUD compact: left feed/quick actions/cluster gauges hidden on coarse/small screens.

## Validation (honest)
Typecheck pass, 436/436 tests, build pass. Browser QA iPhone viewport 390x844 + 844x390 (SwiftShader CPU, NOT iPhone GPU): touch GAS active, speed rose 0.2→2.0 km/h portrait under ~0.4 FPS CPU raster, zero console errors, draws ~778-788, hardwareScaling 1.67 (governor). Screenshots mobile-portrait.png / mobile-landscape.png.
Real FPS verdict = Aryan iPhone test: open link, refresh, landscape, drive 2 min, report HUD FPS + preset. E2E suite not run.

## Round 2 — v0.9.3 (2026-12-19, Aryan: "Abhu be nahi hua fix")
Verified root causes (not guesses):
- GAS DEAD (real bug): App passed a fresh inline onTouchInput every render; MobileTouchControls effect cleanup zeroed touch input on every render (~150 ms), so held GAS/steer died almost immediately. Fixed with stable useCallback + ref-based cleanup (zero only on hide/unmount). QA before fix: 6 s GAS+steer = speed 0.3→0.2 km/h, moved 0.34 m. After: 0.2→10.3 km/h, moved 37 m, steer 0.43 rad, brake→reverse gear -1 (deterministic sim advance, touch events dispatched, SwiftShader).
- SLOW-MO: physics cap was 4 substeps/frame = sim dilated below 30 FPS (15 FPS = half-speed vehicle). Cap now 12 (real-time to 10 FPS; 60 FPS still exactly 2 substeps, deterministic stepping unchanged).
- STALE BUILD: generated registerSW.js never reloaded the page when a new worker took control. Manual registration now reloads once on controllerchange (loop-guarded), polls update every 60 s; explicit skipWaiting/clientsClaim/cleanupOutdatedCaches. Visible v0.9.3 marker on menu + touch HUD. Manifest start_url/scope/icons were absolute ('/', '/icons/...') — broken under GitHub Pages subpath; now relative ('.', 'icons/...') so Add-to-Home-Screen standalone works. One manual refresh/reopen still needed to leave the v0.9.2 worker; after that updates auto-reload.
- DRAW CALLS: 778-788 → 353 landscape / ~394 portrait (same QA scene, iPhone viewport, Low, SwiftShader CPU — not iPhone GPU). Breakdown was player truck 199, AI 156, wildlife 60, ped 32, chunk 38. Phone-tier only (desktop presets untouched): chunk vista 700→540 m, AI 5→3, ped/wildlife halved, shadow caster cap 20, cab interior hidden outside cab/passenger cam, sub-32 cm player detail culled, AI/ped/wild detail + >150 m culled (1 Hz).
- Engine/gear audit: no engine on/off or neutral state exists; auto gearbox, PARK auto-releases on GAS (round 1), doors default closed. Ruled out.
- Fullscreen: 100dvh + safe-area already present; FULL button + rotate hint verified in screenshots; true iOS fullscreen = Add to Home Screen (manifest now valid under subpath).
Validation: typecheck pass, 440/440 unit tests, production build (base /deadly-roads-simulator/), browser QA 844x390 + 390x844 zero console errors, screenshots mobile2-*.png. Final-build portrait QA timed out under CPU throttling (previous run same code: 394 draws, GAS ok). E2E suite not run. Real iPhone FPS still unverified — Aryan retest: open link, refresh once, confirm v0.9.3 marker, landscape, GAS+steer, report HUD FPS.
