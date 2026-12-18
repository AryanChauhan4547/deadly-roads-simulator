# Deadly Roads · Unreal Engine 5 parity starter

**State: import inputs verified. Unreal Editor import, native driving, a packaged Mac application and physical FPS have not been tested.** This is an isolated experiment; the existing browser game is unchanged.

## Generate the two Unreal import inputs

From repo root, use the normal web dependencies for the canonical fixture exporter and a local original Ridgeglass 34 GLB for the coach. The script does not download content or bundle the work-in-progress coach. Use the game's own asset only.

```sh
npm ci
node scripts/export-native-fixture.mjs tests/artifacts/native/parity-fixture-v1.json
python3 scripts/build-ue5-parity-spike.py \
  tests/artifacts/native/parity-fixture-v1.json /absolute/path/to/ridgeglass-34.glb \
  --out tests/artifacts/native/spike
```

This emits `SM_Parity_LowerGorge.glb` plus `ue5-parity-import.json` (hashes, axes, wheel and driver-eye positions, spawn and ford design depth). Keep outputs out of Git. `--check-only` validates without writing; use `--coach-sha256` when locking a test to a specific coach revision.

## First Editor run (pending)

1. Open `DeadlyRoadsParity.uproject` with an available UE5 Editor. Create an empty level. Import the generated road and the original coach separately using [Epic's glTF/Interchange workflow](https://dev.epicgames.com/documentation/en-us/unreal-engine/importing-assets-using-interchange-in-unreal-engine).
2. Check the road at world origin with unit scale and forward +X. Reference checks: 4.2 m starting width, 1,195 m along the route, about 108 m elevation gain, up-facing surface. It is a road strip only, not terrain, a water solver or a driveable world. For a diagnostic collision test only, configure collision for this static strip; no road edge barrier.
3. Check the coach's right-hand driver eye and four wheel pivots with the manifest in UE centimetres. The camera eye is 363.5 cm forward, 62.5 cm right and 221.5 cm above the root, at about 94.29° horizontal FOV. Orient the test vehicle using the exact position and yaw in the manifest. Do not import apparent glTF placement as proof of live steering, brakes, gauges or Chaos physics.
4. Once physics and rendering are integrated, use the same 720p actual render size, 30 s warmup and 150 s foreground test with real motion on M3 and separately on M1. Record frame times (p95, p99, worst and hitches over 50 ms) and CPU/GPU evidence. Target 16.67 ms; no hardware pass without physical runs. Keep first-run settings simple, without assuming high-end renderer features on the baseline Mac.

## What was checked before this commit

Canonical Lower Gorge fixture: 242 stations. The generated road contains 484 vertices and 482 triangles; an independent Blender 4.3.2 import checked the geometry and upward normals. The original hand-ready 64,460-triangle coach re-imported in Blender with the expected driver eye; the input validator checked all four axle pivots. Neither check requires installing Unreal on the player's machine. Houdini/Substance/Unity did not generate anything in this starter.
