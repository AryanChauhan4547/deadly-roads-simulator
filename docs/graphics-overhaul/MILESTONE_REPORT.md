# Graphics/UI Overhaul — Milestone 1 Report (2026-12-17)

Branch: `muse/graphics-ui-overhaul` (base `05b724e`). SnowRunner is the primary
visual reference; all assets/UI are original/procedural, no proprietary content.
This is a validated foundation milestone, **not** a claim of SnowRunner/AAA parity.

## Baseline audit (before)
- Menu: dark dashboard card covering most of the live scene; HUD: cluttered top
  bar + button row; terrain washed-out grey, road pale, truck flat yellow boxes.
- Rendering: ACES named but `toneMappingType`/exposure never pinned (Babylon
  default standard tonemapping); no IBL/environment texture, so PBR had no
  image-based ambient/specular; pipeline could miss binding if camera swapped;
  FXAA stacked on canvas MSAA; hardware scaling ignored DPR except Cinematic;
  rain ignored preset particle multiplier; PerformanceGovernor telemetry-only.
- Screenshots: `screenshots/before-{desktop,mobile}-{menu,driving}.png`
- Headless SwiftShader telemetry (CPU raster, NOT GPU FPS): desktop 5.3 FPS /
  190 ms frame / 1,592 draw calls / 91,618 active vertices; mobile 5.7 FPS /
  176.8 ms / 1,569 draw calls. Zero console errors.

## Implemented
### Rendering/lighting/atmosphere
- `src/engine/GraphicsPresetManager.ts`: pinned ACES tone mapping, per-preset
  exposure (1.0–1.18), vignette (High+), subtle chromatic aberration
  (Cinematic), DPR-aware hardware-scaling ladder, pipeline camera rebind,
  per-preset environment intensity, shadow filtering quality.
- `src/engine/BabylonEngineManager.ts`: scene image-processing defaults +
  environment intensity baseline; WebGL2 default / WebGPU opt-in fallback kept.
- `src/world/SkyAndDayNightSystem.ts`: procedural sky-derived IBL
  (RawCubeTexture from sky colors, sparing refresh, preset-gated), shadow
  filtering, sun/hemi balance under ACES.
- `src/world/WeatherAndDisasterSystem.ts`: smoothed fog transitions, optional
  particle multiplier.
- `src/engine/PerformanceGovernor.ts`: opt-in dynamic resolution (frame EMA +
  hysteresis, bounded by preset baseline, never sharper than preset).
- `src/game/GameController.ts` (integration): preset changes now wire rain
  particle multiplier + enable dynamic resolution at the saved FPS target.

### UI/UX design system, menu, HUD
- `src/ui/styles.css`: semantic tokens (color/type/spacing/radii/shadow/motion),
  interaction states, focus-visible, reduced-motion, responsive breakpoints.
- `src/ui/MainMenu.tsx`: cinematic full-scene menu, editorial typography,
  mission list with real reward/par/cargo data, fleet condition; only real
  existing controls (continue/cargo/passenger/free roam/garage/settings).
- `src/ui/GameplayHud.tsx`: regrouped route/cliff/engine telemetry, cleaner
  cluster; real telemetry only. `MobileTouchControls.tsx` token alignment.
- Coordinator fix: mission title/subtitle stacked (were running inline).

### Materials/environment/vehicle visuals (no physics changes)
- `src/world/ProceduralPBRMaterials.ts`: tileable value-noise albedo/normal/
  roughness generation, wetness response (roughness 0.90 dry → 0.38 wet),
  water/pine/shrub tuning, environment intensity on PBR materials.
- `src/world/TerrainChunkBuilder.ts`: terrain/road/vegetation presentation
  variation within existing chunk/LOD/instancing system.
- `src/vehicles/VehicleBuilderShared.ts`, `OriginalTruckBuilder.ts`,
  `OriginalBusBuilder.ts`: paint/glass/chrome/rubber PBR tuning, light/dirt
  visual detail; proportions, animation hooks and physics interfaces unchanged.

## Validation (actual, this milestone)
- `npm run typecheck` — pass.
- `npm run test:unit` — 7 files, 28/28 tests pass.
- `npm run build` — pass (PWA precache 154 entries, 7,877 KiB).
- Browser run (headless Chromium, SwiftShader WebGL2): menu + cargo mission
  driving captured desktop 1280×720 and mobile 390×844, zero console errors.
  After: desktop 7.1 FPS / 140.6 ms / 1,614 draw calls / 99,946 vertices;
  mobile 6.4 FPS / 156.4 ms / 1,592 draw calls. SwiftShader is CPU
  rasterization — these numbers are regression smoke data only, never GPU FPS.
  Physical-GPU 60 FPS remains unverified.
- Screenshots: `screenshots/after-*.png`, `screenshots/final-*.png`,
  snapshots `screenshots/*-snapshot.json`.
- E2E suite not run this milestone: Playwright's bundled Chromium download
  failed (CDN closed connection); screenshots used a separately installed
  chrome-headless-shell. Run `npx playwright install chromium` then
  `npm run test:e2e` on a machine where the download succeeds.

## Known limitations / next phase
- Vehicles/terrain are still procedural primitive-composed geometry; terrain
  mottling is strong at close range. Next: authored GLB vehicle assets
  (licensed/original), terrain splat blending, road edge/mud deformation
  visuals, vegetation density/art direction on the one hero route.
- WebGPU path still opt-in; GLSL sky shader needs WGSL for WebGPU parity.
- UI next: loading/startup screen, world map/navigation, pause flow polish,
  controller/keyboard focus navigation audit, UI audio hooks.
- Physics integration: none required; `src/physics/*` untouched. Vehicle
  visual changes preserve dimensions/animation hooks for Codex physics work
  on `muse/vehicle-physics`.

## Run it
```bash
npm ci
npm run build
npm run preview   # http://127.0.0.1:4173
# or for development:
npm run dev
```
