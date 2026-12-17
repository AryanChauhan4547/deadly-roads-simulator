# AAA-Inspired Graphics, Physics, and Browser Engineering Research

Research notes for Phase 01, checked on 2026-12-17. These notes translate public material into browser-game priorities; they do not claim access to proprietary engines, source code, vehicle data, or asset files. The named commercial games are visual and design references, not implementation templates.

## Public references and verified findings

| Reference | Publicly documented finding | Browser-game application |
| --- | --- | --- |
| [Gran Turismo 7 display settings](https://www.gran-turismo.com/us/gt7/manual/tips/01) and [online manual](https://www.gran-turismo.com/us/gt7/manual/option/01) | GT7 exposes display adjustments and lets PS5 players prioritize frame rate or ray-tracing/resolution. At 120 Hz some effects and resolution change. | Offer measured quality tiers and keep a frame-time budget. Effects that exceed the budget must scale down. This is a product-design lesson, not evidence about GT7's renderer internals. |
| [GT7 graphics and weather overview](https://www.gran-turismo.com/gb/news/00_1796083.html) | Polyphony Digital describes graphics-mode tradeoffs and weather effects on tire temperature, grip, and engine power. Public pages do not disclose its tire equations or cockpit renderer. | Keep quality modes explicit; model temperature and traction changes as validated gameplay systems. Treat cockpit, lighting, and tire visuals as reference observations only. |
| [SnowRunner official page](https://www.focus-entmt.com/en/games/snowrunner) and [FAQ](https://community.focus-entmt.com/focus-entertainment/snowrunner/blogs/275-snowrunner-faq) | The publisher describes driving heavy loads over mud, water, snow and ice, and vehicle changes such as tire chains and ride-height upgrades. The FAQ identifies its proprietary Swarm engine and terrain simulation. | Prioritize axle load, usable drive torque, surface grip and loaded-vs-empty behavior. The public sources do not disclose SnowRunner's tire equations. |
| [Death Stranding 2 official PlayStation page](https://www.playstation.com/en-us/games/death-stranding-2-on-the-beach/) | The public product description highlights connected open-world terrain, changing time and weather, and varied environments. It does not publish renderer or streaming internals. | Use as a composition and environmental variety reference only; do not infer its engine implementation. |
| [Horizon Forbidden West: deferred texturing](https://www.guerrilla-games.com/read/adventures-with-deferred-texturing-in-horizon-forbidden-west) | Guerrilla describes a visibility pre-pass, tiled deferred texturing, compute shading and foliage/alpha geometry work in Decima. | Keep foliage GPU work and overdraw measurable; Babylon/WebGPU's capabilities are not a drop-in copy of Decima's pipeline. |
| [RoadCraft engine devblog](https://community.focus-entmt.com/focus-entertainment/roadcraft/blogs/195-roadcraft-devblog-building-the-engine) | Focus describes limits around terrain materials, memory and physicalizing only nearby trees when interaction matters. | Stream detail and collision by relevance; keep distant scenery light and make debris/reconstruction persistent state rather than simulating every prop at full fidelity. |
| [BeamNG soft-body physics overview](https://www.beamng.com/game/about/physics/) | BeamNG documents a deformable node-and-beam vehicle structure, distinct from a single rigid chassis. | Treat it as a reference for visible damage and component coupling. Its model is not an appropriate claim for this browser build; start with Havok rigid bodies and validated custom wheel states. |
| [Babylon WebGPU guide](https://doc.babylonjs.com/setup/support/webGPU/) and [WGSL guide](https://doc.babylonjs.com/setup/support/webGPU/webGPUWGSL) | Babylon supports WebGPU and WebGL side by side. WGSL is WebGPU's shader language; Babylon can convert GLSL, but documents a WASM download/startup cost for conversion. | Prefer native WGSL for custom shaders, choose the renderer before scene creation, and retain a tested WebGL2 path. Verify startup and output on actual browsers. |
| [Babylon Physics V2](https://doc.babylonjs.com/features/featuresDeepDive/physics) and [Havok plugin](https://doc.babylonjs.com/features/featuresDeepDive/physics/havokPlugin/) | Babylon recommends Physics V2; its Havok integration runs a WASM engine through a Babylon plugin. | Use Havok for chassis/body collision and ray casts; keep custom tire forces bounded and observable. Physics V2 availability does not itself make a vehicle model realistic. |
| [Babylon scene optimization](https://doc.babylonjs.com/features/featuresDeepDive/scene/optimize_your_scene/), [instances](https://doc.babylonjs.com/features/featuresDeepDive/mesh/copies/instances), and [LOD](https://doc.babylonjs.com/features/featuresDeepDive/mesh/LOD) | Babylon documents draw-call reduction, instancing and mesh LOD as supported optimization tools. | Reuse meshes/materials for repeated scenery; profile before adding quality effects. Validate both GPU time and CPU scene work. |

## Project audit and current evidence

- The checked-in project is a browser-native Babylon.js/React/TypeScript game. It already has WebGL2, opt-in WebGPU, Havok WASM, a 120 Hz fixed-step loop, procedural terrain and two original procedural vehicle builders. There is no licensed production truck GLB in the current asset manifest.
- `OriginalTruckBuilder` and `OriginalBusBuilder` compose the vehicles from generated box, cylinder and wheel meshes. They are useful blockout vehicles, but are not production-detail vehicle models. A new hero model requires original work or a traceable license and attribution.
- Vehicle body paint uses PBR parameter values, while environment illumination/reflection and authored normal/roughness texture sets are not yet a complete automotive material pipeline. A material shader cannot supply missing geometry or art direction.
- `HeavyVehiclePhysics` creates a Havok chassis body and raycast suspension, but engine force and tire friction are currently aggregated at chassis level. Wheel angular speed is derived from vehicle motion, yaw and aggregate slip rather than a separate wheel-inertia/drive-torque integration. The pre-change 6x4 truck configuration also treated its front axle as AWD in wheel-slip presentation despite that axle being marked non-driven.
- Front-wheel animation previously applied the same steering angle to the inside and outside tire. This phase adds Ackermann angles to steering presentation and per-wheel diagnostics; it does not yet replace the bicycle-style aggregate lateral tire model with independently solved tire contact forces.
- `BabylonEngineManager` now selects WebGL2 by default. A visible Chromium run initialized WebGPU but logged a fragment-stage input validation error (`17` fragment inputs against a `16` limit) and produced a black scene. WebGPU is retained behind `?renderer=webgpu` for diagnosis, not advertised as a working default.
- Baseline browser automation on `05b724e` passed 2/2 desktop Chromium end-to-end specs before these changes. The separate SwiftShader configuration is a software-rendered smoke test, not a GPU certification.
- Existing 60-frame telemetry samples on an Apple M3 desktop browser with WebGL2 reported Low: 56.2 FPS / 17.78 ms, High: 59.0 FPS / 16.94 ms, and Ultra: 58.0 FPS / 17.23 ms. These short averages include 112 active terrain chunks and do not contain p95 frame times. They do not establish a stable 60 FPS target across hardware, screen sizes, browsers, or thermal states.
- In the visible 1280×720 browser, the WebGL2 route and camera controls loaded. The instantaneous HUD varied during inspection and is not a controlled benchmark. A WebGPU capture showed a black scene with an uncaptured Babylon validation warning; this is a visual failure, not a performance result.

## Browser constraints and engineering assumptions

### Documented constraints

- WebGPU support depends on the browser, OS, GPU/driver and page security context. Babylon cannot convert an existing WebGPU scene into WebGL2 in place; backend selection has to happen before scene creation.
- 60 FPS allows about 16.67 ms for an entire displayed frame, including rendering, JavaScript, UI, physics and browser/compositor work. A desktop target is measurable, not universally guaranteeable.
- WebAssembly SIMD availability varies across browser/device versions; the Havok documentation calls out older iOS releases as unsupported.
- High-density screens can multiply pixel work. Texture quality, shadow maps, mirror render targets, post-processing and vegetation need resolution-aware budgets.
- Babylon capability checks do not certify that this project's full material/shader set will compile on a particular WebGPU adapter. The observed 16-input validation limit is adapter/runtime-specific evidence from the test browser, not a universal WebGPU limit.

### Project engineering assumptions to validate

- A single rigid chassis with raycast suspension and lightweight per-wheel state is a practical first browser vehicle model. It will not reproduce a commercial soft-body simulator.
- Native WGSL should reduce custom-shader conversion work at startup; actual compile time and frame time must still be measured on target browsers.
- Scene instancing, LOD, fewer mirror pixels and adaptive render scale can protect frame time, but quality settings must be tested on representative integrated and discrete GPUs.
- No available tire calibration data is assumed. Any grip curve is an authored approximation until checked against measured vehicle specifications and stopping/turning scenarios.

## Implementation priorities

1. Keep Babylon.js and the WebGPU target; use WebGL2 as the verified default until the current WebGPU scene pipeline passes real browser rendering tests. Add a renderer smoke check that asserts visible scene output, not only successful engine initialization.
2. Add per-wheel telemetry and correct driven-axle/Ackermann behavior without claiming independent tire physics.
3. Improve cockpit framing and steering/wheel visual synchronization, then certify actual in-game camera views.
4. Replace blockout assets incrementally with original or licensed hero meshes; maintain `ASSET_LICENSES.md` before adding external files.
5. Add a proper HDR/IBL and automotive texture pipeline only with measurable visual and frame-time comparisons.
6. Expand from aggregate forces toward per-wheel torque, brake, slip and suspension contact, using repeatable loaded/unloaded, low-grip, incline, braking and turning tests. Preserve fallback and Havok regression coverage.
7. Record hardware, browser, renderer, resolution, preset, warm-up period, p50/p95 frame times and physics time before calling a performance target certified.

## Custom engineering required

- The game's heavy-vehicle model, torque and gear behavior, per-wheel tire forces, suspension contacts, load transfer, collision and recovery must be authored and calibrated for this project's vehicles. No source-game equations are assumed.
- A real-world visual upgrade needs original or licensed truck, bus, passenger, terrain, vegetation, material, and sound assets. The references above do not grant reuse rights.
- Persistent road reconstruction, connected AI detours, emergency logistics, route-long certification, and resolution-aware performance budgeting are project systems, not features supplied by Babylon.js or Havok.

## Hardware and browser limits

- Desktop and mobile GPUs vary in WebGPU support, shader limits, memory, thermal headroom, and pixel throughput. WebGL2 is retained for compatibility, but neither backend guarantees 60 FPS at every resolution.
- SwiftShader is CPU software rasterization. Its 4–7 FPS measurements in this project are useful for smoke-test diagnosis only and must not be compared with physical GPU performance.
- The 60 FPS desktop goal means a mean frame budget of 16.67 ms; acceptance also needs p95/p99 frame-time captures, physics time, device model, resolution, preset, and a repeatable route/camera.
- For current measured values and unresolved CI timeouts, see [`PERFORMANCE_BENCHMARKS.md`](../PERFORMANCE_BENCHMARKS.md) and [`KNOWN_ISSUES.md`](../KNOWN_ISSUES.md).
