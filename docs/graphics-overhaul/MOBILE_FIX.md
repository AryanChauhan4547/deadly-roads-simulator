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
