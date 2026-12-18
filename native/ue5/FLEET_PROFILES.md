# Native fleet: verified source seeds, not a playable roster

First fleet target: **50 genuinely distinct trucks and 50 genuinely distinct
buses**. Current inventory in this catalogue: **1 original truck and 2 original
buses have offline source proof; 0 are verified driveable in Unreal**. These
numbers do not change the scope of the current Lower Gorge drive gate.

| Original source model | Distinct body job | Verified source wheelbase | Evidence and limit |
| --- | --- | --- | --- |
| Ridgeglass 34 | Long passenger coach | 530 cm | Exact independently round-tripped Blender/FBX skeletal source; 34 passenger seat geometries, not 34 occupied/runtime seats. |
| Ledgewing 22 | Short village-to-market shuttle | 360 cm | Original audited hero mesh and axle pivots; 22 named authoring seat candidates, not an Unreal rig or an active passenger system. |
| Spurline R4 | Compact recovery 4×4 with recovery platform | 336 cm | Exact Blender/FBX reimport checked, with isolated source wheel poses and recovery art anchors. A recovery eye, winch, or underlift anchor is not a rated trailer hookup. |

The [50 truck and 50 bus reference briefs](FLEET_REFERENCE_BRIEFS.md) are held
separately from this source inventory and never change these counts.

## Count different things separately

- **Vehicle model**: unique body/chassis layout, axle/body proportions,
  interior or load function, with its own authoring proof and review. A second
  name, small accessory swap, trim level, LOD, steering side, registration plate
  or recolor does not create another vehicle for the 50/50 target. Require
  reviewers to compare geometry, rig, and role, not just distinct file hashes.
- **Transmission configuration**: a choice for an existing vehicle, such as a
  verified gearbox, low range and ratios. Keep configurations separate from
  model identity. This v1 catalogue can record design-only configurations; it
  does not ship a transmission tune.
- **Material variant**: a finish or livery for an existing model. The variant
  lane never adds to model totals. No market/distribution-ready status comes
  from the fact that a texture or mesh loads.
- **Later licensed vehicles**: separate provenance, approval and import gates.
  Before intake, require a record of the source, asset version, rights holder,
  license terms covering the planned game/export/distribution and intended
  platforms, attribution, and trademark or real-livery review where applicable.
  Do not substitute a stripped logo or a marketplace screenshot for rights
  proof. This catalogue contains no licensed assets and acquires none.

## Real coupling and real passengers: admission gates

- **Trailer or hauled load, on selected trucks only:** author a distinct
  hitch interface and mating trailer anchor; record joint axes, clearance and
  limits. A loaded trailer needs its own physical body, center of mass, axle
  contact and brake/mass response. Define unloaded mass, payload placement,
  tongue load and individual axle limits before tuning. Check coupling,
  clean uncoupling, positive brake response, reverse articulation and stable
  towing on a controlled grade. V1 keeps values unset; it cannot substitute a
  cosmetic prop, unloaded mass, or artistic recovery point for this proof.
- **Bus seating:** one unique seat ID and validated pose/forward axis per
  passenger position, independent driver seat, actual boarding path, door
  clearance and animation timing. Use original or approved realistic, rigged
  passenger models with seated/standing poses and budgeted LODs. Verify
  passengers do not intersect trim, walls or each other and that loading updates
  actual passenger count, mass distribution and unload state. Current source
  seat art is neither character art nor that simulation.
- **Future utility/agricultural tractor:** original nonbranded international-style
  machine, a separate tractor category outside both quotas. Its rear drawbar
  must mechanically couple to a trailer with actual carried mass; verify the
  drawbar/axle response, articulation and controlled braking independently.
  This is a design target only, with no invented model ID, authored geometry
  or playable status.

Run from repo root:

```sh
python3 native/ue5/Scripts/validate_fleet_profiles.py
python3 -m unittest discover -s native/ue5/Scripts -v
```

For an independently accessible source export, add
`--source-export MODEL_ID=/path/to/exact/export` once per asset to verify its
bytes against the catalogue. The JSON is outside cooked Content. It exposes
no native selectors, map entries, runtime ratings or release status. Promotion
requires real Unreal 5.9 import, driver control and supported-role verification
under a new contract. Real assets, not 97 invented placeholder IDs, close the gap.
