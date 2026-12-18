# Milestone 5 — Visual push, AI de-cluster/side-pass, Blender-grade fleet, outer-damage-only, frame generation

Date: 2026-12-18. Branch `muse/graphics-ui-overhaul` (from `84d7d8d`).
Aryan playtest verdict driving this milestone: not AAA, not even 1% good
visually; AI traffic too clustered; AI must try side-pass not reverse every
time; vehicles very bad, use Blender skill; engine damage OFF, outer damage
only, no speed effect; visually outstanding; performance alongside; frame
generation in browser for low FPS.

## AI traffic (less + side-pass)
- Hard cap 5 active AI (was 8), route arc-length spawn slots ~1 km apart,
  >=160 m separation, recycle 340-780 m out with 14 s cooldown, platoon
  gap 30 m. `ai_config.json` updated to match (5 / 30 m).
- Side-pass first: `computeSidePassPlan` geometry (shoulder allowances,
  cliff-side cap, no cliff falls); feasible width -> edge over + crawl past
  at 1.7 m/s, never reverses. Reverse to bay only after stopped standoff
  when side-pass impossible. No-clip guard stops edged-over instead of
  squeezing through player.

## Vehicles — generation route honesty
Blender is NOT installed; tarball download was blocked by a security check,
so no shipped model is Blender-made and none is claimed to be. Parametric
generator rebuilt to Blender-grade standards (v2, ~1,600 lines): chamfered
bodywork, profile cabs, hollow interiors with seats/dash/wheel, tinted
glass, detailed wheels (tread lugs, dished rims, lug nuts), lights/grille/
mirrors/bumpers/exhaust/tanks/cargo variants, embedded generated PBR
textures, vertex-colour dirt/AO. All 150 GLBs regenerated, validation
150/150, avg 318 KB/model, avg ~11k tris. `tools/blender/rebuild_fleet.py`
rebuilds the identical fleet inside Blender (syntax-checked, not executed —
Blender unavailable here). Screenshots: `m5-vehicle-fleet-sheet.png`,
`m5-vehicle-game-{truck,bus,tractor,driving}.png`.
Honest gap: still parametric/stylized, not sculpted hand-authored AAA
vehicles; no true wheel-arch cutouts; interiors simple.

## Damage — outer only
`INTERNAL_DAMAGE_ENABLED=false`: no engine destruction/powertrain failure,
damage modifiers fully neutral (speed/power/handling unaffected, test-proven
identical acceleration), no damage immobilization, legacy saves healed.
Only body/glass/headlamp outer damage + dents/cracked glass visual state.
Recovery dialog remains gated off (deferred to end).

## Visuals
Deeper high-altitude sky zenith/horizon, needle-speckle foliage albedo
(canopies no longer flat cones), darker higher-contrast cliff rock,
richer alpine grass, stronger road rut contrast. Screenshot:
`m5-after-menu.png`, `m5-after-driving.png` (before: `m3-desktop-driving.png`,
`m4b-steering-turn.png`). Honest gap: still stylized low-poly vegetation and
procedural terrain — improved, not AAA/SnowRunner parity.

## Frame generation (browser, honest)
Asynchronous timewarp / camera-motion reprojection (VR-compositor
technique), not DLSS/optical flow. Scene renders half-rate into RTT;
alternate presented frames at 60 FPS lock reproject last real frame to
current camera pose. Settings: Frame Generation Off/Auto/On (default Auto,
persisted), suspended in menu/photo/showroom, HUD is DOM (never ghosts),
stall guard never generates stale frames, telemetry separates rendered vs
presented FPS. Limits: moving objects update on real frames only; near
parallax approximate; if a real render exceeds ~33 ms presented FPS stays
<60. Headless SwiftShader here runs ~0.3-0.7 FPS (also on clean HEAD), so
real engagement measurement needs Aryan's Mac GPU.

## Validation
- Typecheck clean; unit+integration 97/97 (17 files) incl. side-pass,
  spacing, outer-damage, frame-generation tests.
- Fleet validation 150/150 GLBs.
- Build passes. Browser QA headless SwiftShader: menu loads, vehicle
  previews/driving zero console errors (Track B); frame-gen harness warp
  direction verified. E2E suite not run.
- Performance: 60 FPS lock pacing preserved; frame generation halves
  scene-render cost when active; AI count 8->5. Headless FPS is CPU raster,
  not GPU — no 60 FPS claim for Mac until playtested there.

## Overall progress
Milestone 5 scope implemented + tested as above. Overall roadmap count
unchanged in kind (quality improved within counted items); see ROADMAP.md.
