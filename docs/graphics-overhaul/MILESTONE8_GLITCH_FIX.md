# Milestone 8 Glitch Fix — bus sky-fall, wider road, real textures, AI impact, Cinematic FPS
Date: 2026-12-19. Branch muse/graphics-ui-overhaul (from f034c53).
Aryan: "bahut glitches hai bus sky sai necha ghitti hai"; road single-lane but wider
for bus/truck side-pass; design Minecraft-like, use real models; hitting a truck
should push it back / it can fall off the side; Cinematic FPS very low, keep
working until continuous 60.

## Bus falls from sky — root causes fixed
1. Suspension raycast only used terrain heightfield when Havok was absent.
   Chunk LOD0 colliders stream in, so at spawn/mission-start/level-switch a
   Havok miss = no ground = vehicle fell through road. Now heightfield
   fallback also on Havok miss (HeavyVehiclePhysics).
2. Level-change spawn placed vehicle +0.6 m above road (visible drop);
   now +0.02 m. placeAlongRoadSample offset 0.08 -> 0.02.
3. Saved pose reused raw (stale level elevation / saved mid-fall): now
   ground-snap guard remaps to road if |dy|>0.4 m or lateral beyond road.
Evidence: browser QA border-checkpoint bus dy=-0.03 m settled, driving
27 km/h, zero console errors; screenshot m8-glitch-bus-grounded.png.
Tests: 7 levels x truck/bus/fleet-bus/tractor spawn grounded + settle.

## Wider single-lane road
Widths 2.8-4.5 -> 4.2-6.0 m per level (border narrowest 4.4-5.4), bays to
8.4 m, validators/samplers/generator updated, keep-left offset up to 1.15 m,
side-pass max offset 2.6 m. Bus-vs-bus (2.48 m each) side-pass feasible at
minimum width on every level (test). Zero guardrails kept.

## Real models/textures (less Minecraft)
Poly Haven CC0 photographic PBR (registry #247 USED): rock_face,
gravelly_sand, tree_bark_03 diffuse+normal, 1k downscaled 512px (~430 KB),
self-hosted public/textures/cc0/. Terrain splat rock + base gravel, boulder,
schist, pine trunk. Kenney low-poly rejected for this (flat = more blocky).
Honest: vehicles/trees/props still procedural stylized, not photoreal.

## AI collision push + cliff fall
Player-AI OBB impact in road frame: momentum push (mass/speed), AI shoved
back/sideways with yaw skid, gentle contact separates (no clip), wall side
clamps, cliff-lip crossing -> gravity fall + tumble -> recycle spaced.
Player sheds speed + shake + impact audio; outer-damage-only unchanged.
Tests: impact math scaling; ram test shoves AI, falls/recycles.

## Cinematic continuous-60 optimization
Audit found governor blind under frame-gen (generated frames recorded
~16.7 ms, dynamic res never engaged) + triple AA + heavy SSR/SSAO/shadows.
Fixed: governor judges true rendered intervals only, threshold 1.18->1.05,
warmup 45->10, down-cooldown 1.0->0.35 s, max scaling ratio 2.1; frame-gen
Auto engage 2.0->0.8 s, probe 12->60 s (no periodic dip); canvas MSAA off
(FXAA+sharpen remain), Cinematic pipelineSamples 2->1, chromatic aberration
off, SSAO ratio .6->.5/samples 12->8/bilateral 16->8/maxZ 150->90, SSR
steps 220->72/step 2->4/distance 110->60/threshold .03->.09/downsample 2,
shadows 3->2 cascades/180->125 m/PCF medium/caster budget 420->200,
mirrors 512x384->384x288. Still highest tier (DPR 1.5, SSAO+SSR+bloom).
Headless SwiftShader QA: draws 833, verts 131,726 (CPU raster, NOT Mac GPU).
No 60 claim until Aryan Mac test: link, Cmd+Shift+R, Settings Quality=
Cinematic + Frame Generation=Auto, drive Border/Desert 2 min, report HUD
presented+rendered FPS. Adaptive governor+frame-gen should now hold 60
presented by scaling resolution before dropping frames.

## Validation
Typecheck clean; unit+integration 423/423 (20 files; failures during round
fixed + full suite rerun per Aryan rule); build pass; browser QA zero
console errors. E2E not run.
