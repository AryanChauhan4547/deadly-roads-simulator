# ROADMAP.md — 7-Phase Studio Production Roadmap

**DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR** follows a disciplined 7-phase roadmap moving from a deterministic WebGPU/WebGL2 Himalayan vertical slice to a full cross-platform Unreal Engine 5 global release.

---

## Phase 1 — Core Foundation, Schemas & World Architecture *(Completed in Core Engine Snapshot)*
- **Goal:** Establish portable data contracts, 120 Hz fixed-timestep engine loop, WebGPU/WebGL2 initialization, floating origin, spline road graph, and chunked terrain streaming.
- **Key Deliverables:**
  - `src/schemas/` TypeScript contracts & JSON catalogs (`schemaVersion: 1`).
  - `BabylonEngineManager`, `FixedTimestepLoop`, `GraphicsPresetManager`, `PerformanceGovernor`, `EventBus`, `InputManager`.
  - `RoadGraphSampler`, `MountainHeightField`, `TerrainChunkBuilder`, `ChunkStreamer`, `FloatingOriginManager`.
  - `ProceduralPBRMaterials` and `SkyAndDayNightSystem`.

## Phase 2 — Milestone 1: Himalayan Vertical Slice *(In Progress — Playable build under review)*
- **Goal:** Complete an end-to-end playable, offline-capable PWA vertical slice on the 5.1 km Baltal–Zoji Ridge corridor with original vehicles, living-world AI, procedural audio, save persistence, and automated verification.
- **Completed Subsystems on Disk:**
  - `HeavyVehiclePhysics`, `ComponentDamageSystem`, `RecoverySystem`.
  - `OriginalTruckBuilder` (`garuda-k650`), `OriginalBusBuilder` (`himachal-sherpa-420`), `VehicleAnimationController`, `VehicleDeformationSystem`.
  - `LivingWorldEngine` (`TrafficAISystem`, `PassingBayNegotiator`, `RockfallReactionPlanner`, `PedestrianAndWildlifeAI`, `ScriptedDispatcherSystem`).
  - `ProceduralAudioEngine`, `IndexedDbStore`, `SaveManager`, `vite-plugin-pwa` + `HavokPhysics.wasm` build pipeline.
- **Remaining Milestone 1 Work:**
  - Implement `src/main.tsx`, simulation coordinator, mission/rockfall/weather runtime controllers, and React HUD / Garage / Recovery / Pause / Dev Inspector UI.
  - Implement `tests/unit`, `tests/integration`, and `tests/e2e` (Playwright desktop + mobile suites) and verify `npm test`.
  - Capture real-device GPU performance baselines alongside SwiftShader CI verification.

## Phase 3 — Simulation & Mechanical Expansion
- **Goal:** Deepen heavy-vehicle mechanical realism and failure modes without breaking 60 FPS desktop / 30–60 FPS mobile budgets.
- **Planned Scope:**
  - Articulated trailer & semi-trailer coupling (`5th wheel` physics constraint, trailer sway, jackknife recovery).
  - Tire blowout physics, mud bogging sinkage/rutting, and manual winch anchor attachment to trees/rock bolts.
  - Difficulty tiers (*Expedition*, *Veteran*, *Hardcore Ironman*) with manual clutch/splitter shifting and strict fuel/tire wear curves.
  - Dynamic passenger comfort/panic modeling tied to jerk ($da/dt$), lateral $g$, and cliff-edge proximity.

## Phase 4 — Global World Expansion (20,000+ km Target)
- **Goal:** Scale the `RoadGraphSpec` and procedural biome pipeline beyond the initial Zoji corridor to iconic Indian and international mountain regions.
- **Planned Scope:**
  - **India Expansion:** Khardung La, Zoji La full pass, Spiti–Kinnaur cliff tunnels, Kishtwar–Killar cliff shelf, Arunachal Sela Pass.
  - **International Expansion:** Yungas "Death Road" (Bolivia), Stelvio & Trollstigen (Europe), Karakoram Highway, Dalton/Rocky Mountain ice & logging passes.
  - Regional biome packs (alpine snow/ice, tropical monsoon mudslides, high-desert shale), dynamic seasonal weather, bridge weight limits, and persistent road-crew rockfall excavation.
  - Company Management career mode (fleet purchasing, depot expansion, driver hiring, contract bidding).

## Phase 5 — Multiplayer Convoys & Live World Sync
- **Goal:** Enable cooperative mountain hauling and asynchronous competitive challenges.
- **Planned Scope:**
  - Authoritative relay/session server for 2–8 player mountain convoys with synchronized traffic, weather, and rockfalls.
  - Live passing-bay negotiation between human drivers, CB radio / quick-ping callouts, and cooperative winch rescues.
  - Asynchronous ghost/leaderboard time & cargo-integrity challenges per corridor.

## Phase 6 — Native Unreal Engine 5 Client (PC / macOS / Console / Mobile) *(Selected; native implementation not started)*
- **Goal:** Build a separately verified native UE5 client for higher-fidelity rendering and Chaos vehicle physics while retaining the browser client. Start with the route/vehicle data bridge; do not claim native gameplay or platform support until the relevant gate is built and tested.
- **Planned Scope:**
  - Import `RoadGraphSpec` splines into UE5 Landscape & World Partition with Large World Coordinates (LWC). The initial exporter and unit/axis contract are in `scripts/export-unreal-content.mjs` and `ENGINE_MIGRATION.md`.
  - Replace procedural Babylon primitives with high-detail photogrammetry rocks/foliage and licensed or bespoke studio hero CAD/GLB vehicles.
  - Integrate Chaos Vehicles, platform-appropriate rendering, and MetaSounds while retaining identical gameplay rules and telemetry contracts. Nanite and Lumen are device-profile options, not universal requirements.
  - Target native builds: Windows/Linux (Steam), macOS (Apple Silicon Metal), PS5/Xbox Series X|S, and iOS/Android.

### Native client gates

1. **Toolchain and empty project:** Install and pin an Unreal Engine 5 minor version, create a buildable native project and CI/build procedure, and document licenses and required platform SDK access.
2. **Vehicle proof:** Import both vehicle specifications; build a Chaos truck pawn with automatic steering-wheel/wheel animation, independent suspension, loaded/unloaded presets, and measured driving/braking/climbing/recovery behavior.
3. **Route proof:** Import the real route graph with correct axis conversion and elevation, then drive the complete route without teleporting or synthetic mesh movement.
4. **Content and AI:** Add original/licensed vehicle and character assets, cockpit and camera modes, mountain environment, and traffic AI with physical collision and blocked-road recovery.
5. **Platform certification:** Capture reproducible frame-time, memory, input, and packaging results on representative hardware per target; preserve the browser client while gaps remain.

See [ENGINE_MIGRATION.md](ENGINE_MIGRATION.md) for the decision, importer contract, and present verification blockers.

## Phase 7 — Production Launch, Live Ops & Post-Launch Expeditions
- **Goal:** Full commercial release, telemetry-driven balance tuning, and ongoing regional expedition packs.
- **Planned Scope:**
  - Certification, platform achievements, cloud saves, steering-wheel & force-feedback SDK support.
  - Post-launch regional expedition DLC packs and community route-creator tools built atop `RoadGraphSpec`.

## Mountain expansion sequence

The [master design](GAME_DESIGN_DOCUMENT.md#mountain-expansion-acceptance-criteria) defines the scope of every step. These gates supplement the original phases.

1. Certify normal-input driving, suspension, wheel rotation, braking, reversing, cliff falls, camera clearance and all 5 km of road contact for both vehicles. Preserve the 120 Hz solver and WebGL2 fallback.
2. Validate mountainous terrain, water, surface detail, climate, high passes, lighting, vehicles and audio on physical desktops.
3. Verify every ticket, seat, bag, passenger reaction, stop, evacuation and transfer. Add individual animated movement and dialogue.
4. Exercise all ten closure causes with AI queues and physical detours. Validate each of the eight machinery classes and workers through clearance, reconstruction, inspection, withdrawal and restored traffic.
5. Integrate emergency fleets, physical recovery, damage, insurance and supply demand with inhabited settlements. Test long-running independent simulation across save boundaries.
6. Profile asynchronous streaming, instancing, animation and simulation LOD. Record hardware, frame-time distribution, memory, and mobile settings. Obtain independent verification and user review before merging or publishing a release.

## Milestone 2B — Realistic driving and route certification

Track the open [driving and recovery certification issue](https://github.com/AryanChauhan4547/deadly-roads-simulator/issues/1). Reproduce and correct physics or geometry faults, then complete keyboard-only journeys of both vehicles through the full corridor. Capture tire contact, steering, loaded and unloaded handling, uphill and downhill behavior, rough surfaces, rollover, cliff fall and explicit recovery. Use software rendering for launch and deterministic state smoke checks. Review visuals on a visible browser and record hardware frame times separately.

Milestone 2B adds repeatable passenger and cargo load presets, wheel inspection views, cockpit material improvements, lighting and original scenery detail. Record provenance and licenses in `ASSET_LICENSES.md`. SnowRunner is a reference for camera language and environmental density only. Do not reuse its content or code.

Performance work also includes display-density-aware graphics presets, rolling p95 frame telemetry and adaptive render-resolution steps against the selected 30/60 FPS pacing target. Certify the response on physical GPUs at multiple viewport sizes; SwiftShader remains a functional smoke environment.
