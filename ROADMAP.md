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

## Phase 2 — Milestone 1: Himalayan Vertical Slice *(In Progress — Core Modules Built, UI/Entry & Test Suite Pending)*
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

## Phase 6 — Native Unreal Engine 5 Ports (PC / macOS / Console / Mobile)
- **Goal:** Port the portable `src/schemas/` data contracts, road-graph splines, and AI negotiation algorithms to native Unreal Engine 5 C++ for AAA visual fidelity.
- **Planned Scope:**
  - Import `RoadGraphSpec` splines into UE5 Landscape & World Partition with Large World Coordinates (LWC).
  - Replace procedural Babylon primitives with high-detail photogrammetry rocks/foliage and licensed or bespoke studio hero CAD/GLB vehicles.
  - Integrate Chaos Vehicles, Nanite, Lumen, and MetaSounds while retaining identical gameplay rules and telemetry contracts.
  - Target native builds: Windows/Linux (Steam), macOS (Apple Silicon Metal), PS5/Xbox Series X|S, and iOS/Android.

## Phase 7 — Production Launch, Live Ops & Post-Launch Expeditions
- **Goal:** Full commercial release, telemetry-driven balance tuning, and ongoing regional expedition packs.
- **Planned Scope:**
  - Certification, platform achievements, cloud saves, steering-wheel & force-feedback SDK support.
  - Post-launch regional expedition DLC packs and community route-creator tools built atop `RoadGraphSpec`.
