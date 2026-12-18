# DEADLY ROADS: realism target for the browser build

SnowRunner is a direction for terrain, weight and control readability, not a source of assets or screen layouts. PlayStation 5 and PC titles set the visual bar; this is not a claim of equivalent graphics or simulation today.

| Official reference | What to study | DEADLY ROADS interpretation |
| --- | --- | --- |
| [SnowRunner](https://www.focus-entmt.com/en/games/snowrunner) and its [driving tips](https://www.youtube.com/watch?v=-XnYk3TqYbg) | Wet terrain, loaded trucks, clearly readable AWD/diff lock/winch controls | Heavy cargo at walking speed first. Show grip changes in wheel motion and make low range, AWD, diff lock and winch discoverable without changing existing shortcuts. |
| [RoadCraft, PlayStation](https://www.playstation.com/en-in/games/roadcraft/) | Surface construction, machinery and the material contrast of wood, sand and asphalt | One Himalayan depot-to-hairpin scene with irregular rock layers, worn wheel paths, rough road shoulders and properly rooted vegetation. Keep existing exposed cliffs. |
| [American Truck Simulator, SCS](https://www.scssoft.com/press/sheet?p=american_truck_simulator) | Practical work-truck proportions and distinct freight destinations | Authored, unbranded Garuda truck silhouette, functional cab and a visually identifiable depot. |
| [The Bus, TML](https://neu.tml-studios.de/en/spiele/the-bus/) and [Bus Simulator 21, PlayStation](https://store.playstation.com/en-in/concept/233251/) | Cab perspective, seats, mirror visibility and believable boarding | Original mountain coach with visible passengers, readable instruments and standing eye-level views tied to working doors and boarding. |

## First playable benchmark

1. Open on the original route profile and show real startup stages, with no fake progress.
2. At Baltal Depot, drive a loaded truck to the first tight bend using ordinary keyboard or controller inputs, then repeat with the bus. Capture matching chase and cab stills: same time of day, weather, preset, location and camera. No third-party images or textures in the build.
3. Check that the inner tire steers more than the outer one, a short digital tap remains controllable, the truck stops without jumping into reverse, and deliberate reverse works. Also check the feel of low range on a real slope.
4. Record a frame-time distribution (median/p95 and >50 ms frames), not only average FPS. Use the same route and preset before/after, and identify the machine, browser, renderer, resolution, camera and hardware tier. Compare launch, driving and cab separately. Treat SwiftShader as smoke coverage, not a desktop GPU benchmark.
5. Judge the scene at eye height. Fix silhouettes, scale, material response and visual grounding before adding effects. The current procedural graphics are not the final art. Author original vehicles and rocks/vegetation with distance LODs, and leave high-cost effects preset-gated.

Not done: production art for the full route, authored fleet GLBs, rutted mud geometry/tyre deformation, Mac GPU/drive-feel sign-off, and broad controller QA. Preserve the existing roadmap and record actual evidence alongside each delivery.

## First implementation in this branch

- Replaced repetitive pine cone silhouettes near the depot with layered, asymmetric boughs in the existing canopy batch. Same triangle budget, fewer source vertices, positions and road collision unchanged. Kilometre markers only appear on safe shoulders, not on double-drop ledges.
- Added an original Himalayan dispatch opening with the real route elevation profile, four actual boot stages, and stage-specific retry on failure.
- Fixed 30 FPS render-deadline drift on 60/75/120/144 Hz displays; one late-frame recovery is bounded. This fixes a reproducible cadence problem, not every source of stutter or a Mac/60 FPS certification.
- TypeScript and production build passed. Vitest: 42 passed, including boot, canopy, shoulder and pacing regressions.

## Platform direction

The browser build is the playable test harness, not the ceiling for final art. Intended native targets are Mac, Windows PC, Android, iOS, PS5 and PS4. No native build or platform release is certified by a web pass.

- Keep original master geometry and textures separate from compressed runtime exports. Keep material channels, pivots, instrument units, animation names and source licenses consistent. Derive separate mesh LODs, texture sizes and shadow budgets for each tier without maintaining separate vehicle designs.
- Keep route, mission and vehicle specifications portable. Separate input actions and simulated telemetry from interface widgets so keyboard, touch, gamepad and future native builds use the same meaning.
- Author one short playable mountain section at the desired high-end fidelity first. Profile physical devices, then scale down geometry detail, shadow distance, foliage and effects before cutting readable truck silhouettes, cab gauges or road-edge cues.
- Verify each platform independently for frame pacing, memory, controls, legibility and save recovery. Final release work follows only when its build and platform requirements are confirmed.

## 60 FPS from the first milestone

- Visual direction is consistent across platforms. Scale rendering techniques and exposure-preserving detail, not the identity of the scene; never imply identical Ultra settings are feasible on every device.
- Use a 16.67 ms frame interval as the target. Mac M1 is the first physical baseline, with browser/device/OS/renderer, render and display resolutions, preset and power mode recorded. Retest newer Macs and each supported PC, console and mobile hardware tier separately. No target is marked verified without physical hardware evidence.
- Capture normal driving, low-range climb, cab mirrors, traffic, route streaming, rain and night. After warm-up, record at least three minutes from the same scripted route and repeat cold/warm where it matters. Publish average FPS, p95/p99 and worst interval, frame overruns, hitches over 50 ms, and changes in dynamic resolution. Input, streaming and shader-compilation spikes count, not just long stretches with an empty road.
- Treat repeatable over-budget frames as regressions. Do not pass on an average alone; compare against a pinned run, investigate CPU/GPU cost separately, and report the device limits honestly.
- Browser inspector reports a rolling 120-frame sample, not GPU timing. Its over-budget count uses the selected interval plus 1 ms of timestamp tolerance. Use a 60 Hz or matched-refresh run for a 60 FPS budget gate; keep SwiftShader separate and do not extrapolate its performance to M1.
