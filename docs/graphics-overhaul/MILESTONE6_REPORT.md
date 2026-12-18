# Milestone 6 — Graphics/environment only

Date: 2026-12-18. Branch `muse/graphics-ui-overhaul` (from `38eb12e`).
Aryan rated M5 8/100 and chose graphics/environment first; explicit repo
approval given 19:16 IST after security flag.

## Diagnosis (before screenshots)
Washed pale flat lighting, no readable shadows, solid-blue smooth distant
mountains, pale road ribbon with hard edge, flat bright-green cone trees,
sparse roadside, floating boulder, dark menu backdrop.
Before: `screenshots/m6-before-driving.png`, `m6-before-menu.png`.

## Changes
- Lighting/sky/post: raking cross-light sun path at 09:30, warm key/cool
  fill, desaturated blue-grey fog + clear fog density 0.00055→0.0011 for
  aerial perspective, pale horizon sky gradient, planar-deck clouds (no
  vertical streaks), facet-shaded hazy ridge rings, ACES + saturation/
  contrast grading per preset, Low preset now has shadows+ACES+IBL,
  Medium gets CSM+bloom/sharpen/vignette, High bloom/sharpen/SSAO up.
  Default preset was already High (Low in M5 shot = persisted/governor).
- Terrain/road: root-cause fix — splat slope thresholds were miscalibrated
  (45° cliff got almost no rock layer); rock now ramps at geometric slope,
  anti-tiling second breakup, cavity shading, stronger painter contrast,
  larger texture repeats. Ochre road, darker ruts, 2.4 m noise-wobbled
  shoulder apron (ditch soil + berm) killing floating-ribbon edge, strata/
  gully cliff variation, richer alpine grass, boulders embedded deeper.
- Vegetation/props: pines rebuilt as layered drooping branch shelves with
  dark undersides/trunks/deep blue-green (no cones), shrubs/tufts grounded
  and readable, density floor 0.5 (Low no longer barren), inner-shoulder
  delineator stones + cover strip, 2-course retaining walls, grounding
  fixes (no floating props), milestones/flags/debris denser.
- Screenshot iteration: 3 rounds. Round 1 overshot (crushed blacks, lime
  shrubs, orange road); rounds 2-3 rebalanced hemi fill, saturation,
  cliff luminance, shrub/tuft colour, normal strength, fog.

After: `screenshots/m6-after-driving.png`, `m6-after-driving2.png`,
`m6-after-menu.png` (960×540, High, SwiftShader).

## Validation / performance
- Typecheck clean; unit+integration 97/97 (17 files); build passes.
- Browser QA headless SwiftShader: menu + cargo chase at two route spots,
  zero page errors observed in harness runs; cab/mobile shots timed out
  under SwiftShader (~8-9 s/frame CPU raster at High) — not captured.
- Draw calls 1,094, active vertices 249,017 (chase, High, SwiftShader).
  Headless FPS is CPU raster, NOT Mac GPU; no 60 FPS claim. Frame-gen +
  60 FPS lock preserved. E2E suite not run.

## Honest gaps
Improved contrast/detail/depth vs M5, still stylized low-poly: cliff
texture can read cobbled up close, shrubs are simple shapes, valley wall
still dark, vegetation not AAA, menu backdrop dark (UI overlay + shadow
side). Not SnowRunner/AAA parity. Mac GPU FPS/visuals unverified —
Aryan playtest is the verdict.
