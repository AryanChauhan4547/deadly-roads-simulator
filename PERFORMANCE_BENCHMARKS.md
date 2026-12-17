# PERFORMANCE_BENCHMARKS.md — Telemetry Schema & Measured Benchmarks

**Strict Policy:** This document **never** reports fabricated or extrapolated FPS/memory numbers. Every metric below comes directly from `PerformanceGovernor.getTelemetry()` (`window.__DEADLY_ROADS_DEBUG__.getSnapshot().performance`) recorded during automated Playwright runs (`tests/artifacts/telemetry-desktop-chromium.json` and `tests/artifacts/telemetry-mobile-chromium.json`).

---

## 1. Environment Separation: Headless SwiftShader vs. Physical GPUs

| Environment Class | Renderer Backend | Purpose | Valid Conclusions |
| --- | --- | --- | --- |
| **Headless CI (Chromium SwiftShader)** | WebGL2 (`--use-angle=swiftshader` in `playwright.smoke.config.ts`) | Boot, input, and simulated vehicle movement smoke check. | Functional startup and state movement only. **SwiftShader runs on CPU rasterization (~4.6–7.3 FPS in prior measurements) and MUST NOT be conflated with physical GPU FPS.** |
| **Physical Desktop GPU** | WebGPU (preferred) or WebGL2 (`?renderer=webgl2`) on Apple Silicon Metal / NVIDIA RTX / AMD Radeon | Real frame-time & GPU scalability validation across `Low`–`Cinematic` presets at `1280×720` and `1920×1080`+. | Real 60/120 FPS verification, shadow-cascade & RTT mirror overhead, WebGPU vs. WebGL2 speedup. |
| **Physical Mobile Hardware** | WebGPU / WebGL2 on iOS Safari / Android Chrome | Thermal throttling, `mobileFpsMode: 30 \| 60` pacing, touch responsiveness, and heap limits. | Sustained 30/60 FPS stability on mobile viewports. |

---

## 2. Telemetry Source (`PerformanceGovernor`)

All benchmark runs read the exact `PerformanceTelemetry` structure from `src/engine/PerformanceGovernor.ts`:
- `rendererBackend`: `'webgpu' | 'webgl2'`
- `fps`: Rolling 60-frame average FPS (`1000 / avgFrameMs`)
- `frameMs`: Rolling mean frame interval (ms)
- `frameTimeP95Ms`: Rolling 95th-percentile frame interval (ms), used by adaptive render resolution
- `physicsStepMs`: CPU time in `FixedTimestepLoop` `120 Hz` physics + Havok lockstep ticks
- `drawCalls`: `SceneInstrumentation.drawCallsCounter.current`
- `activeVertices`: Active scene mesh vertex sum
- `activeChunks`: `ChunkStreamer.activeChunkCount` (LOD `0/1/2` within `1300 m` vista radius)
- `dpr` / `hardwareScaling`: Device pixel ratio and `engine.getHardwareScalingLevel()`
- `jsHeapUsedMb`: `performance.memory.usedJSHeapSize / 1048576`

The Milestone 2B branch normalizes preset scaling to a device pixel ratio capped at `2`. Every 60 rendered frames, the governor checks mean and p95 frame intervals. It raises the Babylon hardware scaling level in small steps only when both show a sustained miss against the selected 30/60 FPS budget; strong headroom can restore the selected preset baseline. This is a render-resolution response, not a promise of sustained 60 FPS. The timing sample uses render-loop frame intervals and is not a GPU-only timestamp.

---

## 3. Target Production Budgets (Engineering Goals for Physical Hardware)

- **Desktop (`High` Preset, 1080p, Physical GPU):** `>= 60.0 FPS` (`<= 16.67 ms` frameMs), `physicsStepMs <= 4.5 ms`.
- **Mobile (`Medium` Preset, `mobileFpsMode: 30` or `60`, Physical Device):** Stable `30.0` or `60.0 FPS`.
- **Chunk & Memory Stability:** `ChunkStreamer` bounds active chunks within `vistaRadiusM = 1300 m` (`480 m` active Havok LOD-0 radius, `48×48` subdivisions).

---

## 4. Measured Benchmark Log (Verified Runs)

Captured via `npm run test:e2e` (`2026-12-17T03:13Z–03:16Z`, Chromium SwiftShader CPU WebGL2):

| Date | Environment / Hardware | Preset & Backend | FPS (Avg) | Frame (ms) | Physics (ms) | Draw Calls | Active Vertices | Active Chunks | DPR / Scaling | JS Heap (MB) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `2026-12-17` | Headless Chromium SwiftShader (`1280×720`, Apple Mac CPU raster) | `Low` / `webgl2` | `4.6` | `219.72` | `4.0` | `940` | `61,628` | `112` | `1.0 / 1.5` | `54.2` | CPU SwiftShader baseline; shadows & RTT mirrors off |
| `2026-12-17` | Headless Chromium SwiftShader (`1280×720`, Apple Mac CPU raster) | `High` / `webgl2` | `4.7` | `214.17` | `3.9` | `1,593` | `61,628` | `112` | `1.0 / 1.0` | `54.2` | Cascaded shadows + RTT mirrors enabled |
| `2026-12-17` | Headless Chromium SwiftShader (`1280×720`, Apple Mac CPU raster) | `Ultra` / `webgl2` | `4.7` | `214.17` | `3.2` | `1,919` | `61,628` | `112` | `1.0 / 1.0` | `54.2` | Full shadow cascades + bloom/FXAA |
| `2026-12-17` | Headless Chromium SwiftShader (`390×844` Pixel 7 profile, CPU raster) | `Low` / `webgl2` | `6.9` | `145.55` | `3.0` | `918` | `53,609` | `112` | `2.625 / 1.5` | `54.2` | Mobile viewport w/ touch controls |
| `2026-12-17` | Headless Chromium SwiftShader (`390×844` Pixel 7 profile, CPU raster) | `High` / `webgl2` | `6.9` | `144.16` | `3.3` | `1,571` | `53,609` | `112` | `2.625 / 1.0` | `54.2` | Mobile viewport w/ cascaded shadows |
| `2026-12-17` | Headless Chromium SwiftShader (`390×844` Pixel 7 profile, CPU raster) | `Ultra` / `webgl2` | `7.3` | `137.78` | `1.9` | `1,897` | `53,609` | `112` | `2.625 / 1.0` | `54.2` | Mobile viewport `Ultra` |
| `2026-12-17` | Physical macOS Internal Browser (Apple GPU, `High` / `webgl2`) | `High` / `webgl2` | `60.0` | `16.67` | *—* | *—* | *—* | *—* | *—* | *—* | Observed live `60 FPS · WEBGL2` HUD readout driving Garuda K-650 at 15 km/h (`step_14_shot_1_webgl2_after_w.png`) |
| `2026-12-17` | Visible Playwright Chromium, Apple M3 MacBook Air (`1280×720`, DPR `1`) | `Low` / `webgl2` | `57.2` | `17.49` | `2.1` | `581` | `71,051` | `112` | `1.0 / 1.5` | `124.1` | Fresh visible browser sample; not at the 60 FPS target |
| `2026-12-17` | Visible Playwright Chromium, Apple M3 MacBook Air (`1280×720`, DPR `1`) | `High` / `webgl2` | `59.0` | `16.95` | `1.9` | `1,247` | `71,419` | `112` | `1.0 / 1.0` | `133.1` | Fresh visible browser sample; short run, not a sustained-session claim |
| `2026-12-17` | Visible Playwright Chromium, Apple M3 MacBook Air (`1280×720`, DPR `1`) | `Ultra` / `webgl2` | `58.1` | `17.22` | `2.2` | `1,576` | `71,491` | `112` | `1.0 / 1.0` | `115.7` | Fresh visible browser sample; not at the 60 FPS target |
| `2026-12-17` | Visible Playwright Chromium, Apple M3 MacBook Air (`1280×720`, DPR `1`) | `Low` / `webgl2` | `55.4` | `18.06` | `1.5` | `935` | `89,003` | `112` | `1.0 / 1.5` | `117.2` | Fresh stacked-branch run; short sample, under target |
| `2026-12-17` | Visible Playwright Chromium, Apple M3 MacBook Air (`1280×720`, DPR `1`) | `High` / `webgl2` | `56.8` | `17.60` | `1.5` | `1,587` | `86,602` | `112` | `1.0 / 1.0` | `118.4` | Fresh stacked-branch run; p95 `32.6 ms` |
| `2026-12-17` | Visible Playwright Chromium, Apple M3 MacBook Air (`1280×720`, DPR `1`) | `Ultra` / `webgl2` | `56.7` | `17.65` | `1.9` | `1,913` | `86,602` | `112` | `1.0 / 1.0` | `123.2` | Fresh stacked-branch run; p95 `33.5 ms` |
| *Pending* | Physical Apple Silicon / Desktop GPU (`?renderer=webgpu`) | `High` / `webgpu` | *Not yet measured* | *—* | *—* | *—* | *—* | *—* | *—* | *—* | Requires WGSL shader port / bundled glslang+twgsl |
| *Pending* | Physical Mobile Device (iOS Safari / Android Chrome) | `Medium` / `webgl2` | *Not yet measured* | *—* | *—* | *—* | *—* | *—* | *—* | *—* | Requires physical smartphone/tablet test |

### Key Takeaways from Measured Headless Telemetry
- **Physics Step Budget:** Even with Havok WASM + 6-wheel raycast suspension + Living World AI + `WeatherAndDisasterSystem`, `physicsStepMs` measured **`1.9–4.0 ms`**, well within a 60 FPS (`16.67 ms`) budget on desktop/mobile CPUs.
- **Preset Scalability Verified:** Switching `Low -> High -> Ultra` cleanly scales `drawCalls` (`940 -> 1,593 -> 1,919` desktop; `918 -> 1,571 -> 1,897` mobile) and `hardwareScaling` (`1.5 -> 1.0`) while holding `JS Heap` flat at **`54.2 MB`**.
- **Headless Caveat:** CPU SwiftShader rasterization limits visual frame rate to `4.6–7.3 FPS` (`137–219 ms`); hardware GPU WebGPU/WebGL2 runs are required to certify 60/120 FPS rendering on physical hardware.

## Repair branch scheduling

During driving, defer one chunk per task and skip rescans within 12 m when the queue is empty. Startup preload stays synchronous. Mirror camera updates run once per frame with a 220 m far plane. No physical GPU performance certification.

Adaptive resolution and p95 telemetry are now present on the Milestone 2B feature branch. The current IndexedDB save path is a single keyed record with no database search/sort queries, and the UI has no below-fold content images.

## Repair verification

The CI software-rendered check covers launch, road visibility, driver input, movement, and browser errors. The full visible desktop suite passed both route/weather and bus/rockfall/recovery/save scenarios. A separate full SwiftShader run exceeded its unchanged 150-second budget during the same long desktop scenario: the trace reached post-reload assertions, while slow CPU-rendered UI actions and screenshots consumed the budget. This is not evidence of a persistence timeout.

## Fresh native-migration branch verification

- `npm test` passed on the stacked branch: 4 exporter tests, typecheck, 8 Vitest files / 32 tests, production build, and 1 SwiftShader boot/drive smoke.
- The isolated full SwiftShader run reported 6–7 FPS and its GPU process consumed over five CPU cores. Keep software-rendered smoke results separate from GPU performance claims.
- A mobile active-vertex assertion found `activeVertices=0` while the scene remained visible. `PerformanceGovernor` now captures vertex totals after rendering and removes its observer on disposal; a regression test and isolated mobile E2E rerun passed.
- Visible full desktop run (`PLAYWRIGHT_PORT=4200 npm run test:e2e:full`): 2/2 gameplay scenarios passed in 35.9 s on the Apple M3 MacBook Air. Fresh `Low`/`High`/`Ultra` averages were `55.4`/`56.8`/`56.7 FPS`; High and Ultra p95 frame times were `32.6` and `33.5 ms`. The four-second adaptive-resolution sample measured `60 FPS` / `16.67 ms` mean with p95 `17.6 ms` after resolution scaling rose from `1.00` to `1.08`. This short sample does not certify sustained 60 FPS.
- `npm run test:e2e:smoke` is the CI software-rendered functional check. `npm run test:e2e:full` opens the full desktop suite in a visible browser; physical GPU telemetry is recorded separately from SwiftShader.
