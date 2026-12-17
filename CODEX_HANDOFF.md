# CODEX_HANDOFF.md — Engineering & Codex Continuation Guide

This handoff guide enables OpenAI Codex or any incoming studio engineer to immediately navigate, extend, wire, test, and port **DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR**.

---

## 1. Exact Entry Points & Current Repo State

- **Build & Tooling:**
  - `package.json`: scripts `postinstall`, `dev`, `build`, `typecheck`, `preview`, `test:unit`, `test:e2e`, `test`.
  - `vite.config.ts`: copies `HavokPhysics.wasm` into `public/wasm/`, configures React + `VitePWA` (`maximumFileSizeToCacheInBytes: 15 MiB`).
  - `index.html`: mounts `<div id="root"></div>` and `<script type="module" src="/src/main.tsx"></script>`.
- **Core Module Barrels (`src/`):**
  - `src/schemas/index.ts` — All types, validators, math helpers, and `src/schemas/data/*.json` live here.
  - `src/engine/index.ts` — `BabylonEngineManager`, `FixedTimestepLoop`, `EventBus`, `InputManager`, `GraphicsPresetManager`, `PerformanceGovernor`.
  - `src/world/` *(no `index.ts` yet)* — `RoadGraphSampler.ts`, `MountainHeightField.ts`, `TerrainChunkBuilder.ts`, `ChunkStreamer.ts`, `FloatingOriginManager.ts`, `ProceduralPBRMaterials.ts`, `SkyAndDayNightSystem.ts`.
  - `src/physics/index.ts` — `HeavyVehiclePhysics`, `ComponentDamageSystem`, `RecoverySystem`.
  - `src/vehicles/index.ts` — `buildGarudaTruckBundle`, `buildHimachalBusBundle`, `VehicleAnimationController`, `VehicleDeformationSystem`.
  - `src/ai/index.ts` — `LivingWorldEngine`, `TrafficAISystem`, `PassingBayNegotiator`, `RockfallReactionPlanner`, `PedestrianAndWildlifeAI`, `ScriptedDispatcherSystem`.
  - `src/audio/index.ts` — `ProceduralAudioEngine`.
  - `src/storage/index.ts` — `IndexedDbStore`, `SaveManager`.

### Immediate Next Wiring Tasks (If Completing Milestone 1)
1. Create `src/main.tsx` + React UI/HUD + game coordinator connecting `BabylonEngineManager`, Havok plugin initialization (`HavokPhysics()`), `FloatingOriginManager`, `ChunkStreamer`, `HeavyVehiclePhysics`, `LivingWorldEngine`, `ProceduralAudioEngine`, and `SaveManager`.
2. Expose `window.__DEADLY_ROADS_DEBUG__` implementing `DeadlyRoadsDebugAPI` (`src/schemas/telemetry.ts`) for deterministic Playwright inspection.
3. Add `tests/unit/`, `tests/integration/`, and `tests/e2e/` matching `vitest.config.ts` and `playwright.config.ts`.

---

## 2. Non-Negotiable Invariants Checklist

Before modifying or adding code, verify you preserve:
- **Floating Origin:** Rebase threshold `500 m`; toggle `body.disablePreStep = false` on shifted bodies and let `FloatingOriginManager.flushPendingPreStepResets()` reset them in `onAfterPhysicsObservable`.
- **Zero Guardrails:** Never add guardrails or invisible cliff barriers on single-lane routes (`widthMinM` in `[2.8, 4.5]`).
- **120 Hz Fixed Timestep:** Keep `FIXED_DT = 1 / 120` in `FixedTimestepLoop` and use `stepDeterministic()` for test advancement.
- **Left-Handed Babylon Space:** `scene.useRightHandedSystem = false` (`+Y` up, `+Z` forward, `+X` right).
- **Original IP Only:** No OEM vehicle trademarks, no external copyrighted assets, no fake benchmark numbers.

---

## 3. How to Add New Content

### 3.1 Adding a New Truck or Bus (`src/schemas/data/vehicles.json`)
1. Append a new `VehicleSpec` object (`schemaVersion: 1`) to `vehicles[]` in `src/schemas/data/vehicles.json`.
   - Ensure `axles.length` is `2` or `3`, `forwardGearRatios.length >= 4`, and `powerHp`, `torqueNm`, `curbWeightKg > 0` (enforced by `validateVehicleSpec()` in `src/schemas/vehicle.ts`).
2. Add default customization/health/fuel entries if needed in `createDefaultSaveGame()` (`src/schemas/save.ts`).
3. Build or map its visual `VehicleMeshBundle`:
   - Either add a new builder module alongside `src/vehicles/OriginalTruckBuilder.ts` / `OriginalBusBuilder.ts` reusing `src/vehicles/VehicleBuilderShared.ts`, or parameterize an existing builder by `VehicleSpec`.
   - Register `deformableParts`, `wheels`, `mirrors`, `lights`, `gauges`, `driverRig`, and `cameraAnchors` per `src/vehicles/VehicleMeshTypes.ts`.

### 3.2 Adding or Extending Routes (`src/schemas/data/himalayan_route.json`)
1. Add `RoadNode` entries (`id`, `name`, `position`, `kind`, `elevationM`) to `nodes[]`.
2. Add `RoadSegment` entries (`id`, `fromNodeId`, `toNodeId`, `controlPoints` >= 4, `lengthM`, `widthMinM`/`widthMaxM` in `[2.8, 4.5]`, `widthProfile`, `surfaceProfile`, `cliffSide`, `passingBays` with `bayWidthM` in `[6.8, 7.8]` and `sNorm` in `(0, 1)`, `blindCornerZones`, `rockfallZoneIds`, `allowTraffic`).
3. Validate via `validateRoadGraphSpec()` (`src/schemas/roadGraph.ts`). `RoadGraphSampler` and `MountainHeightField` automatically build splines, heightfields, and water fords (`surface: "water_crossing"`) from the JSON.
   - Note: `MountainHeightField.computeFordBedDip()` currently hardcodes ford dip curves for `seg-main-01` and `seg-main-05`; generalize that helper if adding water crossings on new segments.
   - Note: For multi-region corridors beyond `region: 'himalayas'`, widen the `RoadGraphSpec.region` union type in `src/schemas/roadGraph.ts`.

### 3.3 Adding Missions (`src/schemas/data/missions.json`)
1. Append a `MissionSpec` (`schemaVersion: 1`) to `missions[]` in `src/schemas/data/missions.json`.
2. Reference valid `startNodeId`, `destinationNodeId`, and `stopNodeIds` from the active `RoadGraphSpec`.
3. Set `type` (`'cargo' | 'passenger' | 'free_roam'`), `requiredCategory` (`'truck' | 'bus' | null`), `cargoWeightKg`/`cargoFragility` or `passengerCount`, `parTimeS`, and `rewardCredits`.

### 3.4 Extending AI Behaviors (`src/ai/`)
- **Fleet Templates & Counts:** Edit `src/schemas/data/ai_config.json` (`maxActiveTrafficAgents`, `conflictDetectionDistanceM`, `platoonFollowDistanceM`, `fleetTemplates[]`).
- **Passing-Bay Rules:** Modify `evaluateSingleLaneConflict()` in `src/ai/PassingBayNegotiator.ts` (pure function—easy to unit-test).
- **Rockfall Detours & Dead-Ends:** Modify `RockfallReactionPlanner.planAgentReaction()` in `src/ai/RockfallReactionPlanner.ts` and add zones to `src/schemas/data/weather_presets.json`.
- **Radio Alerts:** Add cooldown-gated conditions in `ScriptedDispatcherSystem.evaluate()` (`src/ai/ScriptedDispatcherSystem.ts`).

---

## 4. UE5 C++ Port Mapping Reference

When migrating from WebGPU/Babylon to native Unreal Engine 5 C++ (Phase 6):

| TypeScript Module | Target UE5 C++ Module / Class | Migration Notes |
| --- | --- | --- |
| `src/schemas/*.ts` & `data/*.json` | `FVehicleSpecRow`, `FRoadGraphAsset`, `FMissionSpecRow` (`UDataAsset` / `FTableRowBase`) | Import JSON directly into UE5 DataTables; convert left-handed Babylon `Vec3` (`+Y` up, `+Z` fwd, `+X` right) to UE5 left-handed Z-up (`+Z` up, `+X` fwd, `+Y` right) in cm (`×100`). |
| `RoadGraphSampler` | `ADeadlyRoadSplineActor` (`USplineComponent` + `ARoadGraphManager`) | Replace Barry-Goldman LUT sampling with UE5 `USplineComponent` arc-length queries; keep passing-bay bell curves & Dijkstra graph intact. |
| `FloatingOriginManager` + `ChunkStreamer` | UE5 World Partition + Large World Coordinates (LWC) | Native double-precision LWC eliminates manual `500 m` rebasing in UE5. |
| `HeavyVehiclePhysics` + `ComponentDamageSystem` | `UDeadlyVehicleMovementComponent` (extending `UChaosWheeledVehicleMovementComponent`) + `UVehicleDamageComponent` | Port custom air-brake PSI, brake thermal fade, water-ford quadratic drag, and 18-component fault modifiers directly into Chaos vehicle substeps. |
| `PassingBayNegotiator` + `RockfallReactionPlanner` | `UPassingBayNegotiator` + `AAIHaulerController` (StateTree / BehaviorTree) | Port pure state transitions (`evaluateSingleLaneConflict`, `planAgentReaction`) directly to C++ with zero architectural change. |
| `ProceduralPBRMaterials` + `SkyAndDayNightSystem` | Landscape Auto-Material + `ASkyAtmosphere` / Volumetric Clouds + Lumen | Replace procedural `DynamicTexture` noise with Nanite/photogrammetry meshes and virtual textures. |
| `ProceduralAudioEngine` | MetaSounds (`UMetaSoundSource`) | Map RPM, throttle, retarder, air PSI, horn, and surface enum parameters to MetaSound graph inputs. |
