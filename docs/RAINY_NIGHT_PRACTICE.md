# Rainy Night Practice

Open **Main Menu → Rainy Night Practice**. This checkpoints your current career and starts a separate free roam at Baltal Depot on the existing 5.1 km Himalayan corridor, in the selected truck or bus at **21:30**. You start in the driver's seat; the original rig's headlight spotlights are on, its wipers sweep in the rain, and the existing rain preset lowers available grip. This is not an autopilot, scripted camera tour, or separate map.

Use the usual throttle, brake and steering controls; **C** cycles cameras and **F** switches the lights. Open **Settings** to compare rain with storm or dry conditions. **End practice**, **Esc** (outside a dialog), or reloading the page returns you to the normal career menu. **Continue Journey** restores the checkpoint.

The practice journal copies only your rig selection, customizations, accessibility, graphics and frame cap into a fresh session. Fuel, condition, pose, active mission, money and weather do not carry back from practice. Practice reuses the already-running renderer and physics world; switching does not start a second game engine. The career is checkpointed on entry, so the normal save timestamp may advance. The mode adds no external asset requests, borrowed art or audio files.

- Unit coverage: `tests/unit/rainy-night-practice.test.ts` (journal isolation and vehicle/settings inheritance).
- Browser coverage: `tests/e2e/rainy-night-practice.spec.ts` (load a saved passenger service, enter rainy bus practice, change weather and camera, return to the original service).
- The HUD displays the existing measured render telemetry. A software-rendered 800 × 450 cab check confirmed a selected bus, rain at 21:30, working keyboard throttle (20 km/h on the dashboard in this sample), a rendered wiper, and restoration of the saved fog setting after Escape. The low-preset night road remains quite dark. A software WebGL test is not an Apple Silicon, mobile-device or console benchmark; this feature provides no 60 FPS guarantee.

## Verification on the feature branch

Typecheck and production build passed; 61 unit/integration tests passed. The targeted Playwright path passed on desktop Chromium (1280 × 720) and Pixel 7 emulation (390 × 844). Both used the Low/30 setting of the test career and SwiftShader. The desktop test used Enter, W, C and Esc; the mobile test used touch to enter and change camera and reloaded the page. Both returned to the original foggy passenger run after switching the practice weather to storm. Driving time is stepped deterministically for input assertions, not for FPS measurement. On this software renderer full reloads can take tens of seconds; there is no physical-device sign-off.
