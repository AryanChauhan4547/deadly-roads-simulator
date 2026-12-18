# DEADLY ROADS: Rainy Night playable slice

This is an adaptation of the proposed browser racer, not a replacement of the existing simulator. It keeps road widths, human/AI coordination, brake intent, working missions, original artwork and no guardrails. No racing timer, forced drift, drift score, logos or imported assets.

## Map and visual identity

The existing Baltal–Zoji Ridge route has 5,147 m of main drive from 2,840 to 3,528 m elevation. The stream/load planning envelope for this pass is approximately 2 × 5 km; it is not a claim of ten square kilometres of driveable roads. Keep switchbacks, ridge detours, the tight shelf and the single-lane surface. No designated passing bays.

| District | Design | Play |
| --- | --- | --- |
| Baltal Valley Depot | Warm workshop and headlight pools; dark wet gravel and painted cargo markers | Choose vehicle/paint, check instruments, pull onto the lane |
| Lower Gorge | Dark stratified schist, white water edge foam, trees losing detail in low fog | Ford calmly, stop for traffic, give way using real edge clearance; a future bridge can close after bounded deck/plank damage and reopen after inspection |
| Zoji Summit | Cold diffuse sky, pale rock and snowline, sparse pines, warm village windows | Negotiate blind bends and the shelf, deliver passengers/cargo or turn back safely |

## First 60 seconds

- **0–15 s:** Ready into the depot, choose the original truck or coach, select paint and Rainy Night. Loading reports actual work.
- **15–30 s:** Start engine; headlights/wipers read the actual vehicle state. Driver view shows working speed, gear and RPM with a small route map that does not obscure instruments.
- **30–60 s:** Pull away normally, feel loaded braking, then approach the first blind bend. An encounter is an authored replay fixture for testing, not a mandatory cutscene or a scripted player manoeuvre.

Camera set: chase, hood, driver, wide route view. Existing supported views remain. The optional tour is camera-only, traverses authored road samples slowly, and cancels without relocating the player or overwriting weather or progress. Surface audio, procedural engine tonal bands, turbo, gravel, tyre slip, rain, and passing traffic respond to simulation values rather than loops that ignore gameplay.

## Asset pipeline

Start with the four-wheel mountain coach using Blender Python and no external files. Give parts stable names for four wheel rolls, front steering, steering wheel, lamps, glass, mirrors, cabin, passenger seating and dashboard. Use the original dimensions and restrained paint; keep art scale and physics scale separate. Export GLB with metre-based transforms, then validate mesh triangle count from primitive indices after export; Blender source and GPU triangle counts are not interchangeable. Render front, rear, side and driver-seat views of that exported design. Keep authored meshes separate from simplified runtime colliders. The first asset is not a claim of game-ready LODs, certified animation or a replaced runtime rig.

After that, build truck chassis/body families, trailers with real couplings, short mountain shuttles and regional coaches. Count authored vehicles, compatible playable configurations and cosmetics separately. Reuse submeshes/texture sets, not one truck silhouette with 1,000 paint names.

## Five risks and how to test them

1. **Visual detail versus frame time.** Use silhouette and material contrast ahead of high-cost volumetrics; set mirror, light, particle, cloud and shadow budgets per real device. Reflections only where supported; no global blur that makes the cab unreadable.
2. **Weighty truck/bus controls.** Require normal input tests for a loaded uphill start, repeatable stops, steering recovery, sustained low-range use and tyres at crawl speed. Test chassis, animation and sound from the same telemetry.
3. **Wet night visibility.** Earn believable wet road with authored material response, local spill from lights and fog depth. Test headlights, instruments and road-edge cues in rain and without rain; do not substitute an over-dark color grade.
4. **Streamed world, traffic and damage.** Keep physics width and visual road shoulders in sync. No generated wall/prop may encroach on the usable lane. Verify bridge state and debris blockages through an authored closure, workers, queue release and save/reload. Keep the proposed bridge out of the completed list until this exists.
5. **Web and native distribution.** Verify actual devices separately. Retain the working Babylon.js browser build. Keep GLB, source Blender scripts, physics data, route and save contracts portable; benchmark one native engine and the same short scene before committing to migration. A store release requires separate packaging, store setup and review.

## Two-minute playtest and comparison

Use a repeatable run on the same machine, browser, resolution, preset, route and camera. Record depot start, drive, steering/braking, blind-bend traffic, ford entry/exit and a cab/wide cut. Save real before/after street and dashboard captures at matching poses. Record average FPS, p95/p99/worst frame time, over-budget frames, hitches and renderer. Record capture evidence separately from benchmark timing; captures and software WebGL do not certify performance.

Supported-device target: 60 FPS/16.67 ms budget including Mac M1 as first Mac baseline. Test native and mobile tiers independently; do not promise zero drops on all browsers/platforms. Report route, build, and measured hardware results, not a screenshot’s FPS label alone.

## Authoring tools and delivery priority

Blender is used for the first original coach and its reproducible Python source. Substance 3D can author original material channels later; Houdini is an optional offline tool for terrain, erosion and debris variants. Neither is a browser runtime dependency. If the native spike uses Unreal, put simulation/data bridges in testable C++ and use Blueprints for authorable cameras, weather and mission orchestration. No tool purchase, engine migration or native certification is implied.

For the January 1 handoff, use the verified demo gate from the playtest branch: emphasize one stable rainy-night stretch and explicit evidence; treat the camera tour, new bridge and full fleet as later work if they put the deadline at risk. The Ridgeglass 34 GLB remains separate from the shipping rig until actual gameplay integration passes.
