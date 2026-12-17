# Milestone 2 — Actual Graphical Fidelity Overhaul (2026-12-17)

Branch `muse/graphics-ui-overhaul`, continued from Milestone 1 (`10d6c92`).
Physics (`src/physics/*`, `muse/vehicle-physics` worktree) untouched.
All assets original/procedural; no external downloads, no SnowRunner assets.

## What changed

### Vehicles (truck + bus)
- Shared mesh-batching kit: hundreds of static parts merged per material,
  custom beveled-box, concave profile-prism (fender wheel-arch cutouts) and
  tube-sweep geometry. Estimated visible vehicle draw calls roughly halved.
- Lathe-profile tyres with bead/bulged sidewall/shoulder, 18 stations of
  geometric chevron + shoulder tread lugs, dished rims, 8 hex lug nuts,
  brake drums, coil-over shocks, leaf springs, radius rods.
- Truck: tapered hood, perforated grille, twin-round headlights + fog lamps,
  winch, bullbar, two-tone cab, door seams/handles/hinges, detailed chassis
  (C-channel rails, axles, diffs, propshafts), strapped tanks, exhaust heat
  shields, ribbed cargo bed, mixed crates/tarped loads/barrel pallets,
  mud-splatter decals, dust-wash paint (weathered, no longer toy-yellow).
- Bus: crowned cream roof, AC pod, waist stripe, window seals/curtains,
  luggage bays, destination boards, rear louvers, 36 merged coach seats,
  passengers, overhead racks, roof rack + spare.
- Animation hooks preserved: wheel spin/steer, doors, wipers, mirrors RTT,
  gauges, driver rig, camera anchors, cargo/passenger toggles, deformables.
- GLB: NOT delivered and not faked. Models are original procedural geometry.
  Next step: add `@babylonjs/serializers`, export bundle roots via
  `GLTF2Export.GLBAsync`, load GLB at runtime (pivots/hooks survive as nodes).

### Hero-route environment
- Terrain vertex-color geology at ≥45 m wavelength: warm pale gravel road vs
  cool dark cliff, rut bands, crown, tarmac edge, altitude strata, gully
  streaks, scree, alpine grass, valley floor/river gravel, drainage ditch,
  patchy snowline ~3430 m. Leopard-spot mottling killed.
- Road-biased clustered vegetation: pines (treeline/moisture gated, lean,
  dead bleached pines, 4-tier canopies), shrubs, dry-grass tufts.
- Displaced-icosphere boulders/erratics/talus with strata colors.
- Roadside detail (thin instances, inner side only, zero guardrails kept):
  stone retaining walls, whitewashed milestones, original sign boards,
  prayer-flag strings parallel to road.

### Road surfaces / PBR
- 9 procedural sets (gravel 1024, schist, wet mud, alpine grass, asphalt,
  wet rock, scree, snow, water): albedo + roughness-in-alpha + Sobel normal,
  tileable periodic noise, anisotropy 16, ~825 ms generation (was ~1550 ms
  for 4 sets).
- Terrain splat shader plugin inside the single terrain draw call blends
  gravel/rock/scree/mud/grass/snow/asphalt per-pixel by slope + vertex
  color, ~140 m macro breakup anti-tiling, wetness puddle patches.
  GLSL only; WebGPU falls back to base gravel detail.

### Cameras / post / optimization
- SSAO2 (High 0.5 ratio/8 samples, Ultra/Cinematic higher), SSR on
  Cinematic, pipeline order SSAO → SSR → Default, support-probed fallbacks.
- World shadow registry: vegetation/boulders/masonry/AI cast shadows,
  distance-gated + budget-capped per preset; player shadow casters filtered.
- Cinematic chase camera (closer/lower, over-shoulder, spring lag, turn
  look-ahead, terrain clearance, speed FOV/shake), cab/hood/orbit polish.
- Static chunk freezing, dynamic resolution from init, mirror RTT staggered
  on High (1 mirror/frame).

### Defects found in screenshot QA and fixed
1. Terrain splat plugin crashed init (`reading 'rock'`): Babylon registers
   plugins inside `super()` and calls `getCustomCode()` before constructor
   body; layers now captured via a `super()` argument.
2. Solid window-seal panels blocked the cab view (truck + bus windshield,
   door, rear, bus window band) — removed; frame/pillars are the seal.
3. SSAO crashed in cab view: mirror RTT swaps `scene.activeCamera` and the
   pipeline manager rebound SSAO to the mirror camera. Observer now ignores
   `-mirror-cam-` cameras. Cab console errors: zero after fix.
4. Cobblestone terrain: gravel stone contrast/normal reduced, splat rock
   weight raised; shrubs/tufts/boulders resized, darkened, slope-gated and
   sunk so they no longer float on the cut slope.

## Evidence (headless SwiftShader = CPU raster, NOT physical GPU)
Screenshots in `docs/graphics-overhaul/screenshots/`:
`m2-desktop-menu.png`, `m2-desktop-driving.png` (chase),
`m2-desktop-cabin.png`, `m2-bus-driving.png`, `m2-mobile-driving.png`.
Compare Milestone 1 `final-desktop-driving.png` (mottled terrain, road ≡
cliff, flat yellow box truck).

| Capture 1280×720 High | FPS | Frame ms | Draw calls | Active vertices |
| --- | --- | --- | --- | --- |
| Milestone 1 final | 7.1 | 140.6 | 1,614 | 99,946 |
| Milestone 2 chase | 4.5 | ~220 | 1,224 | 246,239 |

Draw calls −24% despite SSAO prepass + world shadow casters; vertices
+146% (real geometry detail). SwiftShader FPS dropped because CPU raster
pays full price for SSAO + geometry — this says nothing about GPU FPS.
Physical-GPU measurement on Aryan's Mac is still required (below).

Validation: `npm run typecheck` PASS, `npm run test:unit` 28/28 PASS,
`npm run build` PASS, browser drive menu→cargo→cab with zero console
errors. Playwright e2e still not run (browser download CDN blocked;
chrome-headless-shell via @puppeteer/browsers used for screenshots).

## Mac physical-GPU test (Aryan)
```bash
git fetch origin
git checkout muse/graphics-ui-overhaul
npm ci && npm run build && npm run preview
# open http://127.0.0.1:4173 in Chrome/Safari, Settings → Graphics: High, then Ultra
# Drive Cargo Mission; note HUD FPS + draw calls in chase and cab (C key)
# Report: Mac model/chip, browser, preset, FPS chase/cab, any visual defects
```

## Honest remaining gaps vs SnowRunner
- Still procedural primitive-composed vehicles/terrain — detailed, but not
  authored GLB models, no sculpted terrain, no mud deformation/tyre tracks.
- Vegetation is low-poly cones/blobs up close; valley walls smooth at range.
- Menu backdrop scene reads dark/foggy in headless capture; verify on GPU.
- No bridges/tunnels, snowfall, dust particles, wind vegetation yet.
- Physical-GPU FPS/visual QA unverified; cab mirror RTT + SSAO cost on GPU
  unknown. Draw calls 1,224 still high for a web title.

## Progress
- Current milestone (M2 graphical fidelity): vehicles, hero-route
  environment, road PBR/splat, SSAO/SSR, cameras, shadow registry and
  draw-call reduction implemented + screenshot-QA iterated. Remaining:
  physical-GPU verification, GLB export path, vegetation fidelity pass.
- Overall project: 62/102 requirements Implemented/Tested/Verified
  (36 Implemented, 23 Tested, 3 Verified); 28 In Progress; 12 Not Started.
  (Milestone 1 was 45/102.)
