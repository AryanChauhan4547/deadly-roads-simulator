# Driver-seat view fix — 2026-12-19

Aryan: "driver seat sai view khrab hai real bnao".

## Root cause (before screenshots)
Camera sat **behind the rendered driver head** (anchor z −0.32 rel. seat,
plus controller +0.12 fwd/+0.14 up): the blue cap/head filled the centre
of the screen in truck and bus, steering wheel invisible, gauges half
hidden, wipers parked diagonally across the windshield.
Before: `screenshots/driver-before-truck-cab.png`,
`screenshots/driver-before-bus-cab.png`.

## Fixes
- Driver character split into head/torso occluder meshes + arm pivots.
  `setCameraMode('cab')` hides head/torso (all bundles incl. fleet GLB
  donor); arms stay and follow steering from shoulder pivots.
- Eye point at seated head height (offset y 1.12, z −0.10 rel. seat
  base), look slightly down the road, cab FOV 0.99 rad. No back/up
  controller offset.
- Dash cluster smaller (0.78 scale), lower/farther; steering column
  tilt 1.02/0.98 rad so the wheel reads as a wheel, rim framing the
  lower view; gauges/readout readable with real telemetry.
- New cab interior detail (kept in fleet GLB cabs): full-width dash
  top/face, centre stack radio/vents/switches/climate knobs, glovebox,
  grab handle, sun visors, overhead console + dome light; emissive
  bits read at night.
- Mirrors moved to A-pillar eye line; right + interior mirrors visible
  in cab framing, RTT mirrors unchanged (cab-only, preset-gated).
- Wipers park near-horizontal at windshield base (rest −1.32/−1.34 rad)
  instead of diagonal across the view; sweep unchanged.

After: `screenshots/driver-after-truck-cab.png`,
`screenshots/driver-after-bus-cab.png`, night variants
`driver-after-{truck,bus}-cab-night.png` (1280×720, Medium, SwiftShader).

## Validation
- Typecheck + build pass. Unit/integration **434/434** (22 files,
  incl. new `tests/unit/driverView.test.ts`: eye-point bounds,
  occluder toggle, mirrors/dash/interior presence, wheel/dash order
  for truck + bus).
- Browser QA cab truck + bus day/night: zero console errors.
  Headless SwiftShader FPS/draws (~1,250–1,320 draws in cab QA) are
  CPU-raster numbers, **not** Mac GPU; no 60 FPS claim.
- E2E suite not run.

## Honest gaps
Still stylized low-poly interior; arms mostly below dash line in
framing; left mirror needs a glance (no look-around input yet);
A-pillar/door frame thick on the right; fleet GLB cab uses donor
interior (GLB shell hidden in cab). Not AAA/SnowRunner parity.
Aryan's Mac playtest is the verdict: C key to Cab, drive truck + bus.
