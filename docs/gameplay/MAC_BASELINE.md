# Mac hardware baseline

The user's M3 Mac is the first hands-on test device. A physical **M1** remains the optimization floor. M3, other Macs, PC configurations, consoles and mobile each need independent results; no browser or M3 run can certify those platforms.

## Same slice in web and native

```sh
npm ci
node scripts/export-native-fixture.mjs tests/artifacts/native/parity-fixture-v1.json
npm run build
npm run preview
# In another terminal; install Playwright Chromium or set DR_BROWSER_BIN to an existing Chrome executable first.
DR_HEADED=1 DR_PRESET=High node scripts/drive-baseline.mjs
```

The fixture originates in the existing sampler: the 1,195 m Lower Gorge segment through its first ford, including both road edges, shelf offsets, band boundaries, the original coach spec and relative coordinates. Its road points use centimetres with UE X = web Z, UE Y = web X and UE Z = web Y. Vehicle engineering values remain SI. Exported samples are not a replacement for collision terrain or independent water physics.

The browser baseline is a continuous 150-second foreground run after 30 seconds of warmup on hardware, at 1280 × 720 render target with DPR 1. It uses ordinary key presses on a real production mission, rain at 21:00, and chase/cab/hood/wide coverage. It reports actual wall time, frame intervals and windowed in-game telemetry; it is not a full-route completion test. For matched hardware comparisons lock the display to 60 Hz, use fixed render scale where supported (note the build setting), and confirm the measured hardware renderer. Run cold and warm on each hardware tier, battery/power mode controlled. Report simulated elapsed time and distance as well as wall-clock time.

Cloud reproduction flags: `DR_SWIFTSHADER=1 DR_PRESET=Low`. That is a **software-raster behavior smoke test**, not an M1 or M3 performance estimate. Frame callback timings are not GPU timing. Only claim missed/hitch thresholds when supported by the recorded results. Target 16.67 ms, tolerating 1 ms timestamp jitter for the count; prioritize repeatable >50 ms hitches even when average FPS looks fine.

## First native spike (not built or benchmarked yet)

Use the same original coach visuals, route fixture and camera checkpoints in a small arm64 Unreal Engine 5 test level. Use regular LODs, ordinary shadows, one main light, simple wet reflectivity and shallow non-colliding water visuals. Do not make Nanite, Virtual Shadow Maps, hardware ray tracing or Lumen a dependency for the M1 tier. Epic lists [Nanite and VSM on Apple Silicon M2+ (beta)](https://dev.epicgames.com/documentation/en-us/unreal-engine/macos-development-requirements-for-unreal-engine). Test optics, material response, wheel contact and physics on an actual packaged Mac build before selecting a native production stack.

- Import portable visuals through [glTF/GLB Interchange](https://dev.epicgames.com/documentation/en-us/unreal-engine/interchange-import-reference-in-unreal-engine). Preserve named pivots; the GLB alone is not a Chaos-ready vehicle. Create its skeletal wheel rig and collision separately per [Epic's Chaos vehicle workflow](https://dev.epicgames.com/documentation/en-us/unreal-engine/how-to-set-up-vehicles-in-unreal-engine).
- Use C++ for testable dynamics and telemetry where needed; use Blueprints for cameras, weather and game events. Blender is the primary original model pipeline. Substance 3D and Houdini may author original textures and terrain variants offline where available, not as dependencies of the running browser build.
- Compare cliff lip, clear road width and measured depth at shared points (start with ±5 cm positioning/depth tolerance). Compare controlled brake stop, fresh reverse, visible steering, speed/gear/RPM readability and rain transitions. Capture frame, CPU and GPU timing in [Unreal Insights](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-insights-in-unreal-engine) where available.
- Keep Unity as a backup if the Mac spike misses its constraints. Do not port the full game before this checkpoint. Unreal's [Pixel Streaming](https://dev.epicgames.com/documentation/en-us/unreal-engine/pixel-streaming-in-unreal-engine) is remote rendering, not the same as the locally executed browser build.
