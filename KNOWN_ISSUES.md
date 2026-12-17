# KNOWN_ISSUES.md — Technical Limitations & Open Gaps

This log documents verified architectural gaps, browser/headless constraints, and intentional Milestone 1 simplifications.

---

## 1. Repair branch review gates

- The latest main GitHub Action (run `49970786464`) failed in `npm run test:e2e`. Both desktop cases timed out waiting on animation frames or page interaction after preset/render work. The mobile smoke case passed and its recovery case was skipped by the device guard. This does not point to IndexedDB as the cause. CPU SwiftShader is overloaded by full scene rendering and repeated High/Ultra preset changes. CI now runs a separate boot-and-drive software smoke check. Full camera, preset, recovery and GPU frame-time checks remain open in issue #1.
- A frame-time p95 adaptive-resolution governor and display-density-normalized preset scaling are implemented on the Milestone 2B branch. This can lower render resolution under sustained load and restore the selected preset baseline with headroom. It does not guarantee 60 FPS; physical GPU frame-time runs are still needed. Synchronous terrain chunk construction and high-preset mirror/shadow rendering remain possible hitch sources.
- The application has no server query layer or relational database. Save persistence reads/writes one keyed IndexedDB record; bundled catalogs use module imports. N+1 query fixes, secondary database indexes, optimistic server updates and below-fold image lazy loading have no current code path to target.
- The wheel inspection camera clipped into the tire and ground. Its mount and look target have been moved outward and upward. Review the new angle in a visible desktop browser before accepting it.
- The moved wheel camera is verified for framing, but the truck and coach bodies, suspension parts, passengers, roadside vegetation and terrain remain conspicuously primitive. No commercial game assets were imported. Realistic exterior and interior art, detailed passenger rigs, audio mix and atmospheric environment work remain open.
- Full 5 km keyboard journeys, every wheel animation, high pass geography, vegetation density, cockpit quality, WebGPU and sustained physical 60 FPS remain unverified. The latest visible Apple M3/Metal run recorded 55.4–56.8 FPS in short Low/High/Ultra samples. After 240 warm frames, the adaptive-resolution check recorded 60 FPS for about four seconds while increasing hardware scaling from 1.00 to 1.08; this is not sustained certification. Roadside scenery and passenger bodies remain visibly simple. Models use estimated forces and approximate tire slip.
- Storm rockfalls use two configured zones. The mobile crane moves individual Havok bodies with kinematic targets. There is no rigging simulation, road reconstruction, traffic-aware work convoy or complete machinery roster. AI traffic follows splines and cannot yet tumble like the player.
- Riders occupy seats at timed intervals. No walking, detailed luggage meshes, individual injury model, conversation or medical transport network. Relief vehicles have no traffic collision logic. Paid winch and tow reposition the vehicle. Physical cable recovery and insurance remain open.
- Software-rendered browser tests have exceeded 150 seconds during recovery and persistence. The same visible Chromium tests passed. No release approval.

## 2. Browser & Headless SwiftShader vs. Physical GPU Differences

1. **WebGPU Availability in Headless CI**
   - `playwright.config.ts` launches Chromium with `--use-gl=angle --use-angle=swiftshader --enable-webgl --enable-unsafe-swiftshader`.
   - Under SwiftShader, `WebGPUEngine.IsSupportedAsync` typically resolves `false` or falls back to WebGL2 (`BabylonEngineManager.ts`), meaning WebGPU-specific shader paths and GPU timing cannot be verified in headless SwiftShader CI and must be tested on physical WebGPU hardware (Chrome/Edge on macOS Metal / Windows D3D12 / Android Vulkan).
2. **SwiftShader Software Rasterization Frame Times**
   - SwiftShader executes fragment shaders, `CascadedShadowGenerator` passes, `DefaultRenderingPipeline` (FXAA/Bloom/ACES), and RTT mirror passes on CPU threads, yielding substantially lower FPS than hardware GPUs. Headless FPS is **only** valid as a regression smoke check, never as a user-facing performance benchmark.
3. **Mobile Safari / iOS Web Audio & Tilt Permissions**
   - `InputManager.enableTiltSteering()` requires an explicit user-gesture call to `DeviceOrientationEvent.requestPermission()` on iOS Safari.
   - `ProceduralAudioEngine.unlock()` requires `pointerdown`/`keydown`/`touchstart` gesture unlocking; automated headless tests without a user gesture will leave `AudioContext` suspended.
4. **`performance.memory` Availability**
   - `PerformanceGovernor.getTelemetry().jsHeapUsedMb` relies on Chromium's non-standard `performance.memory` API and returns `null` on Firefox, Safari, and strict cross-origin isolated contexts without COOP/COEP headers.

---

## 3. Procedural Geometry vs. Future AAA Assets

1. **Primitive-Composed Vehicles & Props**
   - `OriginalTruckBuilder`, `OriginalBusBuilder`, `AIMeshFactory`, and `TerrainChunkBuilder` construct all vehicles, drivers, pedestrians, wildlife, pines, shrubs, and boulders from Babylon primitive builders (`CreateBox`, `CreateCylinder`, `CreateSphere`, `CreateIcoSphere`, `CreatePolyhedron`) and `512×512` `DynamicTexture` noise.
   - These are intentionally lightweight, zero-license placeholders designed to be swapped cleanly for authored/photogrammetry `.glb` meshes and high-res PBR texture sets in Phase 6 (UE5 / AAA production).
2. **Dynamic Terrain Collider Cost on Low-End Mobile**
   - Each active chunk has a 48 × 48 base grid refined around the shelf. The physics radius defaults to 480 m plus chunk coverage. A single mesh bake can still stall the main thread.

---

## 4. Deferred Systems

- **Multiplayer Convoys & Authoritative Physics Sync:** Deferred to Phase 5; current simulation is strictly single-player local-authoritative.
- **Native UE5 C++ / Chaos Vehicles / MetaSounds / World Partition:** Deferred to Phase 6; current codebase targets WebGPU/WebGL2 + Havok WASM.
- **Articulated Semi-Trailers & Multi-Corridor Streaming (>5.1 km):** Deferred to Phases 3–4; `validateVehicleSpec()` currently enforces `axles.length` of `2` or `3` per single chassis, and `RoadGraphSampler` loads the single `himalayan_route.json` graph.

## 5. Native Engine Migration Status

- Unreal Engine 5 is selected as the native production target, with the Babylon/Havok PWA retained as the browser client. No native Unreal gameplay project, Chaos vehicle, production art, or packaged platform build is present yet.
- The Node.js route/vehicle exporter is covered by deterministic tests. It verifies data conversion only; it does not prove Unreal import, Chaos physics, visuals, performance, or platform support.
- The local development environment used for this change does not have Unreal Engine or Unity installed, so no Unreal project could be opened or compiled. Complete gate 1 in `ROADMAP.md` before native implementation claims.
- Unreal Pixel Streaming is a possible browser delivery path only. It runs the application on a GPU host and streams interactive video/audio; hosting, bandwidth, input latency, and service costs remain unmeasured.
- A fresh isolated SwiftShader run (`CI=1 PLAYWRIGHT_PORT=4188 npm run test:e2e`) confirmed the route/camera/weather desktop case and route/camera/weather mobile case can complete, but desktop bus/rockfall/recovery/save exceeded the unchanged 150 s test budget (the trace shows the save/reload sequence reached its post-reload assertions before total-time expiry). The renderer reported 6–7 FPS and the SwiftShader GPU process consumed over five CPU cores. This is software-rendering cost across many UI actions/screenshots, not a persistence timeout. A separate mobile telemetry assertion found `activeVertices=0` while the scene was visible; render-completion sampling fixes it, verified by a regression test and isolated mobile rerun. CI now uses a minimal SwiftShader boot/drive smoke. The latest visible desktop suite passed both gameplay scenarios on the Apple M3 GPU, with short samples of 55.4–56.8 FPS and a four-second adaptive-resolution sample at 60 FPS; sustained 60 FPS and physical mobile GPU certification remain unverified.
