# DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR

> **DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR**
> The current playable build is the browser client, powered by **Babylon.js 9**, **Havok WebAssembly Physics**, **React 19**, **TypeScript**, **VitePWA**, **Procedural Web Audio**, and **IndexedDB**. **Unreal Engine 5 is the selected native production target; its gameplay client is not implemented yet.**

---

## Table of Contents

1. [Project Vision & Scope](#1-project-vision--scope)
2. [Milestone 1 — Implemented Vertical Slice](#2-milestone-1--implemented-vertical-slice)
3. [Technology Stack](#3-technology-stack)
4. [Architecture & Core Subsystems](#4-architecture--core-subsystems)
   - [4.1 Rendering, Fixed-Timestep & Floating Origin](#41-rendering-fixed-timestep--floating-origin)
   - [4.2 Extreme Single-Lane Mountain Corridor](#42-extreme-single-lane-mountain-corridor)
   - [4.3 Heavy Vehicle Physics & 18-Channel Destruction](#43-heavy-vehicle-physics--18-channel-destruction)
   - [4.4 Original Articulated Vehicles](#44-original-articulated-vehicles)
   - [4.5 Autonomous Living World AI & Passing-Bay Intelligence](#45-autonomous-living-world-ai--passing-bay-intelligence)
   - [4.6 Dynamic Weather, Day-Night Cycle & Rockfall Disasters](#46-dynamic-weather-day-night-cycle--rockfall-disasters)
   - [4.7 Missions, Garage, Audio & Local Persistence](#47-missions-garage-audio--local-persistence)
5. [Controls & Camera Modes](#5-controls--camera-modes)
6. [Directory Structure](#6-directory-structure)
7. [Studio & Engineering Documentation](#7-studio--engineering-documentation)
8. [Installation, Development & Testing](#8-installation-development--testing)
9. [Verification & Benchmark Summary](#9-verification--benchmark-summary)
10. [Long-Term AAA & Cross-Platform Roadmap](#10-long-term-aaa--cross-platform-roadmap)

---

## 1. Project Vision & Scope

**DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR** is an original, skill-based heavy-vehicle mountain simulation built around narrow, unpaved cliffside passes where driver judgment—weight transfer, braking thermal management, low-range gearing, and oncoming traffic negotiation—determines survival.

This repository currently ships **Milestone 1 (Initial Web Playable Build)**: a complete, browser-native 3D simulation of a **5.1 km Himalayan single-lane corridor** designed with modular, engine-agnostic JSON schemas so vehicle specs, road graphs, missions, weather, and economy data port cleanly toward future global expansions and native Unreal Engine 5 builds.

- **Strict Authenticity Policy:** Zero guardrails, concrete safety barriers, or invisible cliff-edge walls on extreme routes; zero fabricated FPS claims; zero stolen/unlicensed brand assets.

---

## 2. Milestone 1 — Implemented Vertical Slice

- **5.1 km Himalayan Single-Lane Corridor** (`seg-main-01` through `seg-main-05`, `2.8–4.5 m` road shelf) plus a **`1,096 m` alternate ridge bypass** (`seg-alt-ridge`), widened **`6.5–8.0 m` passing bays**, water-crossing fords (`0.45–0.49 m`), and `200–450 m` sheer gorge drop-offs.
- **Two Original Articulated Heavy Vehicles:**
  - **Garuda K-650 Expedition 6x4** (440 HP, 2,150 Nm, 9-speed range gearbox, tandem rear dual-tire drive axles, cargo flatbed)
  - **Himachal Sherpa 420 Alpine Coach** (320 HP, 1,420 Nm, 4x4, 34-passenger interior cabin, pneumatic folding doors, roof luggage rack)
- **Havok WASM + Custom Heavy-Vehicle Physics:** 4/6-wheel raycast suspension, anti-roll stabilization, cargo/passenger CG shift, `4L` low-range, differential locks, AWD toggle, engine retarder, air-brake PSI depletion, brake fade above `65%` heat, and hydrodynamic water drag.
- **Progressive Destruction & Recovery:** 18-channel component damage (`chassis`, `engine`, `steering`, `brakes`, `headlights`, `windshield`, 6 suspension channels, 6 wheel channels), real-time vertex mesh denting (`<= 0.34 m`), 4-stage cracked windshield texture, natural cliff falls with **no auto-reset**, and paid Winch / Garage Tow recovery.
- **Autonomous Living World AI:** Independent AI trucks, buses, and cars that negotiate single-lane conflicts via horn/headlight signaling, yield/reverse into passing bays without clipping, reroute onto `seg-alt-ridge` during bypass rockfalls or wait/reverse/request recovery at dead-end rockfalls, alongside village pedestrians, mountain wildlife, and offline Co-Driver/Dispatcher alerts.
- **Missions, Garage & PWA:** Cargo Haul (*Baltal Supply Run*), Multi-Stop Passenger Bus (*Zoji Ridge Express*), and *Himalayan Free Roam*, full paint/LHD-RHD/upgrade Garage, procedural Web Audio synthesis, IndexedDB save/load, desktop/mobile controls, and VitePWA offline support.

---

## 3. Technology Stack

The technology table below describes the existing browser client. The separate native target decision, portability rules, platform constraints, and migration gates are in [ENGINE_MIGRATION.md](ENGINE_MIGRATION.md). The browser build remains playable during the transition.

| Layer | Technology | Purpose |
| --- | --- | --- |
| **3D Rendering** | `@babylonjs/core` `^9.40.0` | WebGL2 default renderer (with `?renderer=webgpu` opt-in), PBR materials, custom sky shader, Cascaded Shadow Maps, RTT mirrors |
| **Physics Engine** | `@babylonjs/havok` `^1.3.14` | WebAssembly rigid-body & raycast collision world (`HavokPhysics.wasm`), stepped in 1:1 lockstep at `120 Hz` |
| **UI Framework** | `react` `^19.3.1`, `react-dom` `^19.3.1` | Dark-charcoal/amber AAA HUD, Main Menu, Garage, Settings, Recovery, Dev Inspector, and Multi-Touch Controls |
| **Language & Build** | `typescript` `^5.8.3`, `vite` `^8.4.4`, `vite-plugin-pwa` `^2.0.0` | Strict TS checking, production bundling, Workbox offline service worker + PWA manifest |
| **Audio & Storage** | Web Audio API, `IndexedDB` (`localStorage` fallback) | Procedural diesel/turbo/retarder/horn/weather synthesis and versioned `SaveGameV1` persistence |
| **Testing** | `vitest` `^5.1.2`, `fake-indexeddb`, `@playwright/test` `^1.59.1` | 21 unit/integration tests + Desktop (`1280×720`) and Mobile (`390×844`) Chromium E2E suite |

---

## 4. Architecture & Core Subsystems

### 4.1 Rendering, Fixed-Timestep & Floating Origin
- **`BabylonEngineManager`** (`src/engine/BabylonEngineManager.ts`): Initializes `Engine` (WebGL2) cleanly by default—avoiding unbundled `glslang`/`twgsl` shader failures in offline WebGPU webviews—while allowing `?renderer=webgpu` for WebGPU evaluation.
- **`FixedTimestepLoop`** (`src/engine/FixedTimestepLoop.ts`): Runs simulation ticks at `FIXED_DT = 1/120 s` (`MAX_SUBSTEPS_PER_FRAME = 4`) in 1:1 lockstep with Havok's `physicsEngine._step(dt)`, and supports selectable `30` / `60 FPS` mobile frame pacing.
- **`FloatingOriginManager`** (`src/world/FloatingOriginManager.ts`): Rebases world coordinates whenever player local offset exceeds `500 m`, shifting static chunks, dynamic bodies, AI agents, and rockfall boulders while toggling `disablePreStep = false` so Havok colliders stay synchronized without FP32 jitter.
- **`GraphicsPresetManager`** (`src/engine/GraphicsPresetManager.ts`) & **`PerformanceGovernor`** (`src/engine/PerformanceGovernor.ts`): Manages `Low`, `Medium`, `High`, `Ultra`, and `Cinematic` profiles across display pixel densities. The governor tracks rolling frame-time p95 and adjusts render resolution in small steps when sustained frame times miss the selected 30/60 FPS pacing target. It also reports `physicsStepMs`, draw calls, vertices, chunks, and JS heap. Physical GPU testing is still required to certify a frame-rate target.

### 4.2 Extreme Single-Lane Mountain Corridor
- **`RoadGraphSampler`** (`src/world/RoadGraphSampler.ts`): Builds ~2 m resolution lookup tables along centripetal Catmull-Rom splines defined in `src/schemas/data/himalayan_route.json`, supporting cosine-bell passing bay widening and Dijkstra alternate-path routing (`findShortestRoute`).
- **`MountainHeightField`** (`src/world/MountainHeightField.ts`): Continuous heightfield with a `24 m` spatial hash carving the narrow shelf road directly into steep schist cliffs (`200–450 m` drops) and riverbed fords.
- **`ChunkStreamer` & `TerrainChunkBuilder`** (`src/world/ChunkStreamer.ts`, `src/world/TerrainChunkBuilder.ts`): Streams `256×256 m` terrain chunks across LOD `0` (`480 m`, `48×48` Havok `PhysicsShapeMesh`), LOD `1` (`820 m`, `24×24`), and LOD `2` (`1300 m`, `12×12`) with `ThinInstance` mountain pines, alpine shrubs, and boulders.

### 4.3 Heavy Vehicle Physics & 18-Channel Destruction
- **`HeavyVehiclePhysics`** (`src/physics/HeavyVehiclePhysics.ts`): Simulates axle raycast suspension, anti-roll bars, dynamic cargo/passenger mass & CG shifts, 6/9-speed ratios, surface friction (`gravel`, `mud`, `rock`, `water_crossing`), crosswind, and thermal brake fade—with a headless analytical fallback for unit tests.
- **`ComponentDamageSystem` & `VehicleDeformationSystem`** (`src/physics/ComponentDamageSystem.ts`, `src/vehicles/VehicleDeformationSystem.ts`): Maps collision impulses to 18 vehicle subsystems—causing real steering pull, brake fade, wheel drag/wobble, engine misfires (`< 60%` health), vertex denting, and 4-level cracked windshield textures.
- **`RecoverySystem`** (`src/physics/RecoverySystem.ts`): Detects overturned (`> 72°`), off-road cliff falls (`cliffEdgeDistM < -3.5`), destroyed engines, or empty tanks without instant auto-resets, dispatching paid Winch-to-Road or Tow-to-Garage recovery.

### 4.4 Original Articulated Vehicles
Built procedurally in `src/vehicles/` (`OriginalTruckBuilder.ts`, `OriginalBusBuilder.ts`, `VehicleBuilderShared.ts`) with zero third-party trademarks or cube placeholders:
- Multi-part steel ladder frames, fuel tanks, exhaust stacks, detailed wheel assemblies (dual rear tires), mirrors with live `RenderTargetTexture` feeds, illuminated dash gauges (speed, RPM, air PSI, fuel), animated steering wheels, wipers, folding bus doors, seated passengers, and dynamic cargo crates.

### 4.5 Autonomous Living World AI & Passing-Bay Intelligence
Orchestrated by **`LivingWorldEngine`** (`src/ai/LivingWorldEngine.ts`):
- **`TrafficAISystem` & `PassingBayNegotiator`:** Spawns autonomous trucks, buses, and cars with varied driver speeds/personalities. Detects oncoming conflicts within `95 m`, flashes headlights/horns, pulls into widened passing bays or reverses safely to yield without clipping, and maintains `>= 18 m` platoon spacing.
- **`RockfallReactionPlanner`:** When `rockfall-bypass-zone` blocks `seg-main-02`, AI agents divert onto `seg-alt-ridge`. When `rockfall-deadend-zone` blocks `seg-main-04` (no bypass), agents reverse to an upstream bay, wait (`waiting_blocked`), and emit `ai:recovery_requested`.
- **`PedestrianAndWildlifeAI` & `ScriptedDispatcherSystem`:** Animated village pedestrians and mountain wildlife (goats, yaks, snow dogs) that flee horns/vehicles, plus cooldown-gated offline Co-Driver/Dispatcher warnings.

### 4.6 Dynamic Weather, Day-Night Cycle & Rockfall Disasters
- **`SkyAndDayNightSystem`** (`src/world/SkyAndDayNightSystem.ts`): Custom GLSL Rayleigh/Mie atmospheric sky dome, animated clouds, twinkling stars, 24-hour sun/moon orbital lighting, and cascaded shadows.
- **`WeatherAndDisasterSystem`** (`src/world/WeatherAndDisasterSystem.ts`): `clear`, `fog`, `rain`, and `storm` presets modulating visibility, fog density, surface friction (`1.0 -> 0.58`), crosswinds (`3.5 -> 18.0 m/s`), PBR surface wetness, rain particle systems, and Havok-simulated falling boulder rockfalls.

### 4.7 Missions, Garage, Audio & Local Persistence
- **`MissionManager`** (`src/missions/MissionManager.ts`):
  - **Baltal Supply Run (`cargo`):** Haul 7,400 kg of fragile hydro-turbines & medical crates to Gompa Summit Village while preserving cargo integrity.
  - **Zoji Ridge Express (`passenger`):** Multi-stop mountain bus run (`Baltal Valley Depot -> Chorten Tea-House Shelter -> Gompa Summit Village`) tracking passenger comfort & panic (`calm`, `nervous`, `terrified`).
  - **Himalayan Free Roam (`free_roam`):** Open exploration, weather/time experimentation, and hazard practice.
- **`ProceduralAudioEngine`** (`src/audio/ProceduralAudioEngine.ts`): Pure Web Audio diesel rumble, turbo spool, retarder growl, `Ab3 + C4` dual-tone horn, air-brake hiss, tire surface noise, rain/wind ambience, collision impacts, and rockfall rumble.
- **`SaveManager` & `IndexedDbStore`** (`src/storage/`): Persists credits, vehicle health, fuel, customizations/upgrades, active rockfalls, player pose, mission progress, and accessibility settings.

---

## 5. Controls & Camera Modes

| Action | Desktop Key | Notes |
| --- | --- | --- |
| Accelerate / Brake & Reverse | `W` / `S` or `↑` / `↓` | Auto-reverse engages when holding brake at near-stop (`Auto-Shift` on) |
| Steer Left / Right | `A` / `D` or `←` / `→` | Supports Gamepad, Touch UI, and Mobile Tilt Steering |
| Parking Brake | `Space` | Holds vehicle on steep mountain grades |
| `4L` Low-Range / Diff-Lock / AWD | `L` / `X` / `U` | Essential torque & traction on mud/steep hairpins |
| Engine Retarder | `B` | Downhill speed control without overheating service brakes |
| Manual Gear Down / Up | `,` / `.` | Works alongside or independent of Auto-Shift |
| Headlights / Hazards / Signals | `F` / `Z` / `Q` & `E` | Required in night/fog blind corners |
| Horn / Wipers / Bus Doors / LHD-RHD | `H` / `V` / `G` / `T` | Horn scatters wildlife and signals AI at blind turns |
| Cycle Camera | `C` | Cycles `Chase` → `Cab (Cockpit)` → `Hood` → `Orbit` |
| Toggle No-HUD Mode | `Shift + H` | Clean immersive view with unobtrusive restore button |
| Dev AI & Rockfall Inspector | `F9` | Inspect live AI states, FPS/memory, trigger rockfalls/weather |
| Recovery Dispatch / Pause Menu | `R` / `Esc` | Winch/Tow dispatch & Main Menu |

---

## 6. Directory Structure

```text
deadly_roads/
├── index.html                        # App shell & PWA icon links
├── package.json                      # Dependencies & npm scripts
├── vite.config.ts                    # Vite + React + VitePWA + Havok WASM copy plugin
├── vitest.config.ts                  # Vitest jsdom unit/integration config
├── playwright.config.ts              # Desktop (1280x720) & Mobile (390x844) E2E config
├── scripts/copy-havok-wasm.mjs       # Copies HavokPhysics.wasm to public/wasm/
├── scripts/export-unreal-content.mjs # Exports route and vehicle schema data for UE import
├── scripts/export-unreal-content.mjs # Exports canonical route/vehicle schemas for UE import
├── public/icons/                     # 192x192 and 512x512 SVG + PNG PWA icons
├── src/
│   ├── main.tsx                      # React 19 entry point
│   ├── App.tsx                       # Root UI state & modal orchestration
│   ├── game/GameController.ts        # Babylon + Havok + AI + Mission orchestrator
│   ├── engine/                       # BabylonEngineManager, FixedTimestepLoop, Presets, Input, Governor
│   ├── world/                        # RoadGraph, HeightField, ChunkStreamer, FloatingOrigin, Sky, Weather/Rockfalls
│   ├── vehicles/                     # OriginalTruckBuilder, OriginalBusBuilder, Animations, Deformation
│   ├── physics/                      # HeavyVehiclePhysics, ComponentDamageSystem, RecoverySystem
│   ├── ai/                           # LivingWorldEngine, TrafficAI, PassingBays, RockfallPlanner, Wildlife, Dispatcher
│   ├── missions/MissionManager.ts    # Cargo, Passenger Bus & Free Roam mission engine
│   ├── audio/ProceduralAudioEngine.ts# Web Audio synthesizer
│   ├── storage/                      # IndexedDbStore + SaveManager (SaveGameV1)
│   ├── schemas/                      # Engine-agnostic TypeScript interfaces + JSON data catalogs
│   └── ui/                           # Dark-charcoal/amber React HUD, Menus, Garage, Settings, Inspector, Touch
└── tests/
    ├── unit/                         # roadAndTerrain, physicsAndDamage, missionsAndSave
    ├── integration/                  # livingWorld (passing bays, rockfalls, wildlife, dispatcher)
    ├── smoke/                        # Fast SwiftShader boot and drive check
    └── e2e/                          # deadly-roads.spec.ts (Desktop & Mobile Playwright verification)
```

---

## 7. Studio & Engineering Documentation

| Document | Contents |
| --- | --- |
| [`AGENTS.md`](AGENTS.md) | Engineering invariants, build/test commands, strict anti-fabrication rules |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Subsystem architecture, event bus, and native UE5 migration boundaries |
| [`GAME_DESIGN_DOCUMENT.md`](GAME_DESIGN_DOCUMENT.md) | Full AAA game vision & Milestone 1 gameplay loop |
| [`TECHNICAL_DESIGN_DOCUMENT.md`](TECHNICAL_DESIGN_DOCUMENT.md) | Physics equations, AI state machines, PBR shaders, audio, IndexedDB schema |
| [`ROADMAP.md`](ROADMAP.md) | 7-Phase roadmap from Web-First Vertical Slice to 20,000+ km & native platforms |
| [`ENGINE_MIGRATION.md`](ENGINE_MIGRATION.md) | UE5 native client decision, content conversion, platform constraints, and migration gates |
| [`FEATURE_STATUS.md`](FEATURE_STATUS.md) | Granular matrix of Completed / Partially Implemented / Planned / Deferred features |
| [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md) | Honest log of current limitations & headless vs hardware distinctions |
| [`ASSET_LICENSES.md`](ASSET_LICENSES.md) | Provenance & licensing register (100% original procedural assets + MIT/Apache-2.0 deps) |
| [`PERFORMANCE_BENCHMARKS.md`](PERFORMANCE_BENCHMARKS.md) | Measured telemetry logs (SwiftShader CI vs physical GPU runs) |
| [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md) | Developer guide for adding trucks, buses, routes, missions, and UE5 C++ ports |

---

## 8. Installation, Development & Testing

**Prerequisites:** Node.js `>= 20` and npm `>= 10`.

```bash
# 1. Install dependencies (automatically copies HavokPhysics.wasm to public/wasm/)
npm install

# 2. Start local Vite development server
npm run dev

# 3. TypeScript strict check
npm run typecheck

# 4. Run Vitest unit & integration suites
npm run test:unit

# 5. Build production + PWA bundle into dist/
npm run build

# 6. Preview production build locally at http://127.0.0.1:4173/
npm run preview

# 7. Run a short software-rendered boot and drive smoke test
npx playwright install chromium   # First time only
npm run test:e2e:smoke

# 8. Run the full functional suite in a visible desktop browser
npm run test:e2e:full
```

---

## 9. Verification & Benchmark Summary

### Wheel camera adjustment

| Before | After |
| --- | --- |
| ![Previous wheel inspection angle clipped into the wheel](docs/gameplay/cargo-wheel-before-2b.jpg) | ![Moved wheel camera showing the tire and axle](docs/gameplay/cargo-wheel-after-2b.jpg) |

- **Wheel camera verification:** The existing Milestone 2B draft PR captured the before/after inspection angle below. Its functional suite passed three applicable cases, with the mobile recovery case skipped by its device guard.
- **Telemetry:**
  - *Headless Chromium SwiftShader (CPU WebGL2):* `4.6–4.7 FPS` desktop / `6.9–7.3 FPS` mobile, `physicsStepMs 1.9–4.0 ms`, `918–1,919` draw calls across `Low`/`High`/`Ultra`, `112` active chunks, `54.2 MB` JS heap.
  - The fresh visible GPU run is summarized below; short 57–59 FPS samples do not certify sustained 60 FPS.
  - See [`PERFORMANCE_BENCHMARKS.md`](PERFORMANCE_BENCHMARKS.md) for full methodology and caveats.
- **Verification on the Unreal-migration branch:** `npm test` passed (4 exporter tests, typecheck, 32 unit/integration tests, production build, and SwiftShader smoke); visible desktop gameplay passed 2/2 route/weather and bus/recovery/save scenarios. Fresh Apple M3 samples were 55.4/56.8/56.7 FPS at Low/High/Ultra. A four-second adaptive sample reached 60 FPS after scaling increased to 1.08; this does not certify sustained 60 FPS.
- **Software renderer limit:** The separate full SwiftShader suite exceeded its unchanged 150 s budget during the desktop bus/recovery/save scenario; trace evidence indicates CPU rendering and slow UI actions/screenshots, while save/reload assertions completed. CI now runs only the short software-rendered boot/drive smoke, and the full functional suite remains available in a visible desktop browser.
- **Current graphics:** Gameplay art remains primitive/procedural and does not approach the reference-game visual quality. See [`ENGINE_MIGRATION.md`](ENGINE_MIGRATION.md) for the selected Unreal native target and implementation gates.
- See [`PERFORMANCE_BENCHMARKS.md`](PERFORMANCE_BENCHMARKS.md) and [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md) for measurements and remaining limitations.

---

## 10. Long-Term AAA & Cross-Platform Roadmap

Milestone 1 establishes the browser-native simulation core and portable JSON schemas. Subsequent phases in [`ROADMAP.md`](ROADMAP.md) expand into:
- **Phases 3–4:** Trailer articulation & jackknifing, tire blowouts, deep mud/snow deformation, company management, and **20,000+ km** across Indian Himalayas (Zoji La, Sach Pass, Kinnaur, Spiti, Ladakh, Sikkim, Arunachal) and global mountain corridors (Karakoram, Yungas, Alps, Rockies, Alaska, Andes).
- **Phase 5:** Server-authoritative WebSocket convoy multiplayer, cooperative rescue, and cloud saves.
- **Phases 6–7:** Native Unreal Engine 5 (C++ / Chaos Vehicles / Nanite / Lumen) ports for Windows, macOS (Apple Silicon Metal), PlayStation 5, Xbox Series X|S, iOS, and Android once native hardware builds are compiled and certified.
