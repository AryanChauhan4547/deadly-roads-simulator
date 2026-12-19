# Gas/Brake + FPS + Steering + Blur + N+1 + Cache — v0.9.3 (2026-12-19)
Aryan iPhone 17: gas/brake not working, FPS low, steering controller, blurry, N+1, cache/session fast load.

## Root causes
1. GAS killed by React cleanup: App passed inline onTouchInput; MobileTouchControls effect cleanup zeroed input on every re-render (~150ms HUD) — held GAS died instantly. Fixed stable useCallback + ref cleanup.
2. Stale SW build: old page kept old JS. Manual SW registration, controllerchange auto-reload once (loop-guarded), 60s update poll, skipWaiting/clientsClaim/cleanup, relative manifest paths, visible v0.9.3 marker menu+driving.
3. Sim slow-mo: MAX_SUBSTEPS 4 dilated time below 30 FPS. Now 12, real-time to 10 FPS.
4. FPS: phone tier budgets — vista 700->540m, shadow casters cap 20, AI 5->3, ambient life 0.5, vegetation floor 0.12, phone detail culling (interior hidden outside cab, small/AI detail culled >150m). QA draw calls 778 -> 353 landscape / 349 portrait (SwiftShader, not iPhone GPU).
5. Steering controller: wheel default visible while driving (STEER), buttons/slider in Settings, multi-touch with GAS.
6. Blur: Low was 0.75 effective on iPhone. Now maxDPR 1.5, scaling 1.0, sharpen up; governor floor 0.8 effective, ladder cuts post/draws before resolution. QA canvas 675x312 at 844x390 CSS (governor floor under SwiftShader).
7. N+1: catalog .find() over 152 vehicles -> Map index O(1). Traffic/chunk lookups already Map-based (audited). No per-frame DB queries; save via IndexedDB single record.
8. Cache/session: precache app+wasm, runtime CacheFirst fleet GLB/textures (30d, 200 entries), session save (level/vehicle/settings/pose) persists, SW update flow delivers new builds.

## QA (iPhone viewport, SwiftShader CPU — NOT iPhone GPU FPS)
Landscape: version v0.9.3, Low, draws 353, GAS active, speed 0.3->10.3 km/h in 6s sim, moved 36.8m, steer 0.426 rad, brake->0 + reverse gear -1, steerVisible true, zero console errors.
Portrait: draws 349, speed 0.2->11.6, moved 36.5m, steer 0.415, zero errors.
Tests 440/440, typecheck+build pass. E2E not run.
Screenshots: mobile2-drive-landscape.png, mobile2-drive-portrait.png, mobile2-menu-*.png, mobile2-settings-landscape.png.
Honest: real iPhone FPS/feel = Aryan test. Check v0.9.3 marker visible; if old version shows, close tab/reopen once.
