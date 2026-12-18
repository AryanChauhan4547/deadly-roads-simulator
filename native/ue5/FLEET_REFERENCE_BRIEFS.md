# Native fleet reference briefs: 50 trucks and 50 buses

This is the content backlog, not a vehicle roster, release checklist, or build.
The [100 design slots](Data/fleet-reference-briefs.v1.json) describe 50 trucks and
50 buses, six separate trailer briefs, and one utility-tractor brief outside
both quotas. The [source inventory](FLEET_PROFILES.md) remains **one original
truck and two original buses with offline asset evidence; zero verified
driveable in Unreal**. Only the three source seeds link to a slot. No meshes,
textures, footage, logos, paid assets, likenesses, or game files are bundled.

## Start with the current build

1. **BU-01 / Ridgeglass 34:** integrate the approved-to-proceed dashboard
   design and the existing original coach shell/rig. Confirm live road-readable
   dials, seat/camera alignment, hands clear of wheel and rim, headlights,
   mirrors, braking and passenger clearance on a real first drive. A Blender
   preview does not close the Unreal or runtime-passenger gates.
2. **TR-01 / Spurline R4:** give the original short recovery truck its own
   driver-eye dashboard and instrument layout. Do not reuse the coach dashboard,
   its scale or its eye point. A recovery eye, underlift or winch is not a
   rated trailer joint and does not close a towing acceptance gate.
3. **BU-02 / Ledgewing 22:** confirm the short mountain shuttle earns a distinct
   slot through short-axle handling, door clearance, actual boarding and
   seating. For the first genuine combinations, prototype **TR-34 / Ridge
   Sideboard + short cargo dolly** and **TR-29 / Lowboy Prime Mover + machinery
   lowboy** as separate physics bodies. Their proposed routes require clearance
   checks before they can become selectable.

These are production priorities, not evidence of delivery. Do not delay a
verified scoped preview until the entire fleet exists; do not call it the
completed build.

## Reference rules

The JSON contains publisher/developer references, including
[SnowRunner](https://www.focus-entmt.com/en/games/snowrunner) for heavy loads
against terrain, [RoadCraft](https://www.focus-entmt.com/en/games/roadcraft/)
for work-specific vehicle roles, [Heavy Duty Challenge](https://www.aerosoft.com/us/shop/games/truck-traffic/4140/heavy-duty-challenge-the-off-road-truck-simulator)
for distinct driver-eye cabins,
[ATS Heavy Cargo](https://www.scssoft.com/press/sheet?p=american_truck_simulator_heavy_cargo_pack_DLC)
for separate loads and trailer roles, and
[Bus Simulator 21](https://www.astragon.com/press-releases/detail/bus-simulator-21-brands-showcase-trailer),
[Fernbus](https://www.aerosoft.com/en/shop/games/bus-train/simulators/1148/fernbus-coach-simulator)
and [The Bus](https://neu.tml-studios.de/en/spiele/the-bus/) for different bus
layouts, boarding, and trip cadence. A design does not assert that a cited game
ships that exact combination or that its content can be reused.

Take reference from the function, proportions, material character and animation
timing. Produce original designs with their own body surfaces and unbranded
details. Consider a downloadable third-party asset only after its provenance
and terms are checked for commercial game use, incorporation and redistribution
on intended platforms; verify attribution and relevant branding rights. Check
the asset's license, not the publisher page for the game that inspired it.
Keep an intake record with source URL, SHA-256, author, license snapshot, scope,
attribution and rights notes. Public gameplay and fan mods are not a license
to extract game files. The reference catalog approves no external asset.

## Promote a slot with evidence, not by renaming it

- Real model identity needs an independently reviewed silhouette and geometry,
  workable axles and turning sweep, a different body and load function or
  seating/door layout, and its own gameplay acceptance test. A recolor, mirrors
  alone, straight swap of badge, LOD, or a new tooltip does not add a model.
- Store a validated source file, asset hash/version, rig, friction/gear/mass
  parameters, seat/camera and hardpoint contracts, and import evidence. For buses,
  prove boarding, exits, passenger geometry and mass with people actually in
  the run. For trucks with trailers, prove a physical coupling, independent
  bodies and brakes, loaded axle limits, ground clearance and stable reverse
  articulation. Nothing in this file is a tuned spec or a rating.
- Treat every road suggestion as unverified. Lower Gorge remains single-lane
  with no designated passing bays or cliff-side widening. A rig that cannot
  fit stays unavailable on that road. Future **regional roads** is a wider road
  class for specific roles, not a fourth verified level. Keep lowboy combos,
  heavy specialty vehicles, long double decks and multi-articulated buses off
  untested tight routes.
- Test the versioned Unreal build on supported hardware. Record the tested
  device, route, preset, loaded vehicle, passengers and test capture; do not
  inherit the browser FPS figure or a dry drive when claiming performance.
  Load only relevant vehicles, textures and LODs; the 100 briefs do not add
  100 actors or assets to the playtest.

Run the offline validation from the repository root:

```sh
python3 -B native/ue5/Scripts/validate_fleet_reference_briefs.py
python3 -B -m unittest discover -s native/ue5/Scripts -v
```

Structural checks keep source and design counts separate and catch malformed
slots, direct duplicate briefs, incompatible trailers and missing attribution.
The validator cannot prove similarity, licensing, visual quality, fit, route
clearance or driveability; reviewers and runtime tests must establish those.
