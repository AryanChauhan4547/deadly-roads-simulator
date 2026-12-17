# KNOWN_ISSUES.md — Technical Limitations & Open Gaps

This log documents verified architectural gaps, browser/headless constraints, and intentional Milestone 1 simplifications.

---

## 1. Current Repository Snapshot Gaps (Pre-Integration)

1. **Missing Application Entrypoint & UI Layer (`src/main.tsx`)**
   - `index.html` loads `/src/main.tsx`, which is not yet present in this directory snapshot.
   - Because `src/main.tsx` and the React UI layer (Title/Vehicle Select, Driving HUD, Touch Controls, Garage/Upgrades, Recovery Modal, Settings, Dev Inspector) are not yet written, `npm run build` (`tsc --noEmit && vite build`) will fail at Vite bundling or produce no interactive UI until the integration/UI worker lands `src/main.tsx`.
2. **Missing Automated Test Directories (`tests/`)**
   - `package.json`, `vitest.config.ts`, and `playwright.config.ts` reference `tests/unit`, `tests/integration`, and `tests/e2e`, which do not yet exist on disk. `npm run test:unit` and `npm run test:e2e` cannot pass until those suites are authored.
3. **Missing `src/world/index.ts` Barrel**
   - Unlike `ai/`, `audio/`, `engine/`, `physics/`, `schemas/`, `storage/`, and `vehicles/`, `src/world/` currently has no `index.ts` barrel export; callers must import individual files (`src/world/ChunkStreamer.ts`, etc.) unless an `index.ts` is added.
4. **Runtime Weather/Rockfall/Mission Glue**
   - `src/schemas/mission.ts`, `src/schemas/weather.ts`, and `src/ai/RockfallReactionPlanner.ts` implement the contracts and AI reactions, while the top-level mission progression evaluator (checkpoint/stop boarding triggers, cargo jolt damage accumulator, passenger panic computation) and physical rockfall boulder spawner still need to be wired inside the main game loop.

---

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
   - `TerrainChunkBuilder` creates a `96×96` `PhysicsShapeMesh` per `lodLevel = 0` chunk within `650 m` (`ChunkStreamer`). On entry-level mobile CPUs, rapid teleportation or high-speed driving across chunk boundaries can spike Havok mesh-collider bake time unless `maxBuildsPerFrame` (default `4`) is tuned downward on `Low` preset.

---

## 4. Deferred Systems

- **Multiplayer Convoys & Authoritative Physics Sync:** Deferred to Phase 5; current simulation is strictly single-player local-authoritative.
- **Native UE5 C++ / Chaos Vehicles / MetaSounds / World Partition:** Deferred to Phase 6; current codebase targets WebGPU/WebGL2 + Havok WASM.
- **Articulated Semi-Trailers & Multi-Corridor Streaming (>5.1 km):** Deferred to Phases 3–4; `validateVehicleSpec()` currently enforces `axles.length` of `2` or `3` per single chassis, and `RoadGraphSampler` loads the single `himalayan_route.json` graph.
