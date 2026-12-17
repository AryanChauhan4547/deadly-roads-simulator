# TECHNICAL_DESIGN_DOCUMENT.md — Deep Engineering Specification

This document specifies the exact mathematical models, state machines, shaders, audio graphs, and persistence contracts implemented in `src/`.

---

## 1. Heavy Vehicle Physics (`src/physics/HeavyVehiclePhysics.ts`)

### 1.1 Dynamic Mass, CG & Inertia Tensor
Given curb weight $m_{\text{curb}}$, clamped cargo mass $m_{\text{cargo}} \le 1.3 \cdot m_{\text{maxPayload}}$, and clamped passenger count $N_{\text{pax}}$ ($72\text{ kg}$ per passenger):
$$m_{\text{total}} = m_{\text{curb}} + m_{\text{cargo}} + 72 N_{\text{pax}}$$
Cargo and passengers shift the center of mass upward and rearward:
- Truck: $\Delta z_{\text{CG}} = -1.45 \cdot \frac{m_{\text{cargo}}}{m_{\text{total}}}$, $\Delta y_{\text{CG}} = 0.36 \cdot r_{\text{cargo}} + 0.24 \cdot r_{\text{pax}}$
- Bus: $\Delta z_{\text{CG}} = -0.45 \cdot \frac{72 N_{\text{pax}}}{m_{\text{total}}} - 0.65 \cdot \frac{m_{\text{cargo}}}{m_{\text{total}}}$, $\Delta y_{\text{CG}} = 0.44 \cdot r_{\text{cargo}} + 0.24 \cdot r_{\text{pax}}$
- Inertia tensor (box approximation with heavy-chassis multipliers):
  $$I_x = \frac{1.15}{12} m (h^2 + l^2), \quad I_y = \frac{1.10}{12} m (w^2 + l^2), \quad I_z = \frac{1.25}{12} m (w^2 + h^2)$$

### 1.2 Raycast Suspension & Anti-Roll Bars
For each wheel $w \in \{0 \dots 2N_{\text{axles}}-1\}$ (4 wheels on `4x4`, 6 wheels on `6x4`):
- Raycast downward in vehicle `-up` direction over length $L_{\text{ray}} = L_{\text{rest}} + R_{\text{wheel}} + 0.08\text{ m}$ (ignoring self `PhysicsBody`).
- Effective rest length incorporates suspension damage sag: $L_{\text{eff}} = \max(0.12, L_{\text{rest}} - \text{sag}_w)$.
- Compression $x_w = \text{clamp}(L_{\text{eff}} - (d_{\text{hit}} - R_{\text{wheel}}), 0, L_{\text{eff}} + 0.12)$ and compression rate $\dot{x}_w = (x_w - x_{w,\text{prev}}) / \Delta t$.
- Spring-damper normal force:
  $$F_{N,w} = \max\bigl(0,\; x_w \cdot k_{\text{axle}} \cdot m_{\text{upgrade}} \cdot m_{\text{dmg},w} + \dot{x}_w \cdot c_{\text{axle}}\bigr)$$
- Cross-axle anti-roll torque coupling ($k_{\text{arb}} = 0.28 \, k_{\text{axle}}$):
  $$F_{\text{left}} = \max(0, F_{N,L} + (x_L - x_R) k_{\text{arb}}), \quad F_{\text{right}} = \max(0, F_{N,R} - (x_L - x_R) k_{\text{arb}})$$
  Applied in world space at each wheel's ground hit point.

### 1.3 Powertrain, Traction & Air-Brake Thermal Model
- **Torque Curve:** Piecewise linear over normalized RPM $u_{\text{rpm}} \in [0, 1]$ (`0.78 -> 1.00 -> 0.92 -> 0.68`).
- **Drive Force:**
  $$F_{\text{drive}} = \frac{\tau_{\text{engine}} \cdot g_{\text{gear}} \cdot g_{\text{final}} \cdot m_{\text{lowRange}} \cdot 0.87}{R_{\text{wheel}}}$$
- **Effective Surface Friction:**
  $$\mu_{\text{eff}} = \mu_{\text{surface}} \cdot \text{clamp}(\mu_{\text{weather}}, 0.35, 1.15) \cdot \bar{\mu}_{\text{wheelDmg}} \cdot (1 + b_{\text{tractionUpgrade}})$$
  Base $\mu_{\text{surface}}$ (`src/schemas/world.ts`): `tarmac: 0.94`, `rock: 0.84`, `gravel: 0.72`, `water_crossing: 0.52`, `mud: 0.45`.
- **Driven Axle Share & Diff Lock:** `6x4` uses `0.84` (AWD/tandem engaged) or `0.62`; `4x4` uses `1.0` or `0.62`. On non-tarmac surfaces, `diffLock` boosts traction by `1.24×` (vs `0.86×` unlocked).
- **Pneumatic Air Brakes & Thermal Fade:**
  - Brake application drains `1.8 PSI` on initial press + `3.6 * brake * dt` PSI continuously; diesel compressor restores `(1.6 + 2.8 * rpmNorm) * dt` PSI while fuel remains.
  - Brake heat increases by `brake * |v| * 0.95 * (1 - coolingBonus) * dt` and cools by `(2.0 + |v| * 0.34) * (1 + coolingBonus) * dt`.
  - Above `65%` heat, clamping fades down to `0.32×`; below `55 PSI`, air clamping drops down to `0.28×`.
- **Hydrodynamic Ford Drag:** When water depth $d_{\text{eff}} > 0.05\text{ m}$ (`0.42 m` minimum on `water_crossing` surfaces, up to `0.49 m` in `MountainHeightField`):
  $$F_{\text{hydro}} = -\frac{1}{2} \rho_{\text{water}} C_d A_{\text{sub}} v |v|, \quad \rho_{\text{water}} = 1000\text{ kg/m}^3,\; C_d = 1.1,\; A_{\text{sub}} = w \cdot \text{clamp}(d_{\text{eff}} - 0.1, 0.08, 0.75)$$
- **Lateral Tire Model:** Below `1.2 m/s`, uses damped kinematic bicycle yaw + anti-creep hill-hold; above `1.2 m/s`, computes front/rear slip angles (`atan2`), arctan cornering stiffness, and friction-ellipse coupling `sqrt(max(0.18, 1 - longSlip * 0.68))`.

---

## 2. Component Damage & Mesh Deformation Pipeline

1. **Collision Capture (`ComponentDamageSystem.ts`):**
   - Registers on `PhysicsBody.getCollisionObservable()` (`setCollisionCallbackEnabled(true)`).
   - Filters micro-contacts (`impulse < 850` or `< 0.08 s` cooldown).
   - Transforms world impact point & normal into vehicle local space and computes normalized severity:
     $$\text{severity} = \text{clamp}\!\left(\max\!\left(\frac{\text{impulse} - 800}{36000},\; \frac{\text{impulse} / \max(4000, m_{\text{total}})}{5.5}\right),\; 0.02,\; 0.72\right)$$
   - Maps `localPos` to affected `DamageComponentId`s (weighted `1.0`, `0.65`, `0.40` for primary/secondary/tertiary hits) and appends to `deformHits` (capped at `MAX_STORED_DEFORM_HITS = 64` for save persistence).
2. **Mechanical Degradation (`getModifiers()`):**
   - Damaged `steering` reduces steering lock (`0.42 + 0.58 * h`) and adds directional pull.
   - Damaged `suspension_*` softens springs (`0.32 + 0.68 * h`) and adds static sag (`(1 - h) * 0.16 m`).
   - Damaged `wheel_*` cuts tire grip, increases rolling drag (`1 + (1 - h) * 2.6`), and introduces wheel wobble (`(0.78 - h) * 0.16 rad`).
   - Damaged `engine` caps torque (`0.25 + 0.75 * h`) and triggers rhythmic misfire dropouts below `60%` health.
3. **Visual Deformation (`VehicleDeformationSystem.ts`):**
   - Iterates `DeformablePart` meshes whose `VertexBuffer.PositionKind` buffers were cached at build time.
   - Displaces vertices within `deformRadius = 0.75 + intensity * 1.15 m` using quadratic falloff, capping total vertex displacement at `0.34 m` from original rest positions, and tilts high-`bendSensitivity` parts (bumpers, mirrors, exhausts).
   - Renders 4 escalating procedural spiderweb crack levels onto the `512×256` `windshieldOverlay` `DynamicTexture`.

---

## 3. Single-Lane Passing Bay & Rockfall State Machine (`src/ai/`)

### 3.1 `PassingBayNegotiator` State Transitions
```
[cruising] 
   │ (oncoming within 95 m on road width < 5.0 m)
   ▼
[signaling_conflict] ──(oncoming yielded: |lat| >= 1.6 m or inPassingBay)──> [cruising (creep past)]
   │
   ├──(bayAhead reachable within 55 m before meeting point)──> [yielding_to_bay] ──> [waiting_in_bay]
   │                                                                                        │
   ├──(bayBehind exists OR no bayBehind -> upstream junction turnout)                       │ (oncoming cleared + 0.8s)
   │      └──(approachDistM <= 75 m)──> [reversing_to_bay] ─────────────────────────────────┴──> [cruising]
```
- **AI-vs-AI Tie-Breaker:** When two AI agents conflict on the same segment, `agent.id < oncoming.id` holds/creeps while the higher-ID agent yields/reverses, preventing symmetrical reverse deadlocks.
- **Platoon Spacing:** `applyPlatoonSpacing()` enforces `>= 18 m` gap (`platoonFollowDistanceM`) plus vehicle half-lengths behind same-direction agents.

### 3.2 `RockfallReactionPlanner` State Transitions
- Syncs `RockfallRuntimeState` (`falling` or `blocking`) by segment ID.
- Runs `RoadGraphSampler.findShortestRoute()` (Dijkstra) excluding blocked segments:
  - **Bypass exists (`seg-main-02` → `seg-alt-ridge`):** Switches route before entering the blocked segment, or if already upstream on the blocked segment, reverses to the upstream node (`0.02` / `0.98`) and takes the bypass in state `rerouting_rockfall`.
  - **Dead-end chokepoint (`seg-main-04`):** Approaches to stop buffer (`24 m + 0.5 * lengthM`), enters `waiting_blocked`, reverses into a nearby `bayBehind` (`<= 95 m`) if clear behind, and after `3.5 s` (or if boxed in) transitions to `requesting_recovery` and emits `ai:recovery_requested`.

---

## 4. Procedural PBR Materials & Terrain Synthesis (`src/world/`)

- **Spline & Heightfield:** `RoadGraphSampler` builds ~2 m LUTs using centripetal Catmull-Rom (`alpha = 0.5`) and cosine-bell passing-bay widenings. `MountainHeightField` hashes road entries into `24 m` cells (`7×7` lookup) and blends road shelves (`shoulder = halfWidth + 0.45 m`), switchback embankments, terminal pads (`16–20 m` radius), and 200–450 m cliff dropoffs into macro `fbm2D` / `ridgeNoise2D` massif terrain.
- **Vertex Splatting & `512×512` PBR:** `TerrainChunkBuilder` writes per-vertex RGBA colors (`gravel`, `mud`, `rock`, `water_crossing`, alpine grass, high-altitude snow above `3,440 m`) paired with `ProceduralPBRMaterials` (`512×512` `DynamicTexture` albedo, Sobel/gradient bump, and roughness maps). `setWetness(0..1)` scales terrain roughness from `0.88` (dry) to `0.32` (wet) and mud roughness down to `0.20`.

---

## 5. Procedural Web Audio Graph (`src/audio/ProceduralAudioEngine.ts`)

Unlocks on first `pointerdown`, `keydown`, or `touchstart` and synthesizes 8 continuous/event channels into `masterGain`:
1. **Diesel Engine:** `sawtooth` sub (`19–81 Hz`) + `triangle` harmonic (`2.02×`) → `WaveShaperNode` (`createDieselCurve(16)`, `2x` oversample) → resonant `lowpass` filter, with sputter/pitch jitter when `engineHealth < 0.6`.
2. **Turbocharger:** `sine` (`1,350–4,350 Hz`) → `bandpass` (`Q = 4.5`) scaled by RPM, throttle, and engine health.
3. **Exhaust Retarder:** `square` (`1.45×` engine fundamental) → `lowpass` (`190 Hz`) active when decelerating with retarder engaged.
4. **Dual-Tone Air Horn:** Two `sawtooth` oscillators tuned to `207.65 Hz` (Ab3) and `261.63 Hz` (C4) → `lowpass` (`1,550 Hz`).
5. **Low-Air Chime:** Pulsed `980 Hz` sine chime when `airPressurePsi < 65`.
6. **Surface Tire Loop:** `2 s` pink/white `AudioBuffer` → `bandpass` filter tuned per `SurfaceType` (`gravel`, `mud`, `water_crossing`, `rock`, `tarmac`).
7. **Wind & Rain Ambience:** `bandpass` wind (`200–860 Hz`) + `highpass` (`2,300 Hz`) rain noise bed.
8. **One-Shot Impacts & Pneumatics:** `triggerAirBrakeHiss()` (`3,200 Hz` burst), `triggerImpact()` (`115 Hz -> 32 Hz` thud + crunch burst), and `triggerRockfallRumble()` (`170 Hz` lowpass rumble).

---

## 6. Persistence & PWA Offline Strategy (`src/storage/`, `vite.config.ts`)

### `SaveGameV1` Schema (`src/schemas/save.ts`)
- Stored in IndexedDB (`deadly-roads-db`, object store `saves`, key `primary-save`) via `IndexedDbStore`, with automatic JSON `localStorage` fallback (`deadly-roads-fallback:primary-save`) if IndexedDB is unavailable.
- Persists: `credits`, `selectedVehicleId`, `selectedPreset`, `mobileFpsMode`, `accessibility`, `playerPose` (`worldPos`, `rotationQuat`, `segmentId`, `sNorm`, `immobilized`), `activeRockfalls`, `vehicleCustomizations`, `vehicleHealth` (all 18 components + `brakeHeatPct` + `airPressurePsi` + up to 64 `deformHits`), `vehicleFuelPct`, `completedMissionIds`, `bestMissionRatings`, `worldTimeHours`, `weather`, and `activeMissionSnapshot`.
- Migrated/validated safely via `validateAndMigrateSaveGame()`.

### PWA Caching (`vite.config.ts`)
- `VitePWA` (`registerType: 'autoUpdate'`) precaches `**/*.{js,css,html,svg,png,wasm,json,webmanifest}` up to `15 MiB` per file so `HavokPhysics.wasm` (~2.09 MB) and the entire game run offline once installed.

## Driving audit

Active road triangles split down to 0.7 m maximum edge length on the shelf. Render and Havok use one mesh. Normal maps use height differences. The origin manager owns player rebasing. Keyboard driving still requires steering through the opening bend. Full corridor certification is pending.

Wall-side passing bays widen toward the cut. Wheel contact forces follow terrain normals so steep banks cannot provide vertical suspension support. Off-road falls still require explicit recovery.

## Mountain climate

Temperature uses a 6.5 °C/km lapse approximation plus time and moisture offsets. Cloud height affects haze, crosswind and traffic visibility. Presets remain artist tuning, without measured calibration.
