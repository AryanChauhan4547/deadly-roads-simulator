# Deadly Roads · Unreal Engine 5.9 production starter

**State: import inputs and offline level plan verified. Unreal Editor import, native driving, a packaged Mac application and physical FPS have not been tested.** This is the native production source, with a scoped diagnostic starting point. The browser playtest is separate.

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

## Generate the diagnostic level (Unreal Editor run pending)

Target **UE 5.9.0** first. Production C++ targets use 5.9 build defaults. The bootstrap script accepts 5.6.x only for a separate asset-only diagnostic copy. Start with the [native UE 5.9 Mac runbook](NATIVE_COACH_HOST.md) for the version report, explicit Editor compile, import and first coach drive. Use a clean copy of this dedicated project
and the default glTF asset pipeline with [Interchange](https://dev.epicgames.com/documentation/en-us/unreal-engine/importing-assets-using-interchange-in-unreal-engine) enabled. The Python and Editor Scripting Utilities plugins are enabled for the Editor only.

```sh
python3 native/ue5/Scripts/bootstrap_lower_gorge.py --check-only \
  --inputs "$PWD/tests/artifacts/native/spike" --report "$PWD/tests/artifacts/native/level-plan.json"
python3 -m unittest discover -s native/ue5/Scripts -v
```

On an authorized host with an existing Unreal Editor, use [Epic's full editor script launch](https://dev.epicgames.com/documentation/en-us/unreal-engine/scripting-the-unreal-editor-using-python):

```sh
export DR_UE5_INPUTS="$PWD/tests/artifacts/native/spike"
export DR_UE5_REPORT="$PWD/tests/artifacts/native/editor-level.json"
"$UE_EDITOR" "$PWD/native/ue5/DeadlyRoadsParity.uproject" \
  -ExecutePythonScript="$PWD/native/ue5/Scripts/bootstrap_lower_gorge.py" -log
```

Require **editor-level-saved** in the report; exit status alone is not sufficient.
The script uses [AssetImportTask](https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/AssetImportTask?application_version=5.9), [LevelEditorSubsystem](https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/LevelEditorSubsystem?application_version=5.9), and [EditorActorSubsystem](https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/EditorActorSubsystem?application_version=5.9).
It checks the road hash and source geometry, rejects imported bounds that differ by
more than 2 cm, and adds the graded road, PlayerStart, fixed RHD eye reference and
diagnostic daylight. It refuses existing generated assets or dirty map work. Use
a clean project copy if a failed run left partial generated output. It never
deletes or overwrites assets. Configured static road collision is not gameplay
collision evidence.

## Integration and package gates (not run)

1. Open **/Game/DRParityGenerated/L_Parity_LowerGorge**. Verify upright geometry,
   actual road contact at spawn, no cliff barrier, 4.2 m starting width, and
   correct driver-eye aim and FOV. This is a road strip, not a fully authored world.
2. Import the original coach with a pivot-preserving workflow, a separate
   chassis collider and Chaos suspension. Verify wheels, brake, steering, controls
   and cabin behavior in the level. Do not count a static road or seat camera
   as a drivable game.
3. Make the saved map the package's default and include it explicitly in a
   Development Mac cook. Use the editor packaging command or
   [UAT BuildCookRun](https://dev.epicgames.com/documentation/en-us/unreal-engine/build-operations-cooking-packaging-deploying-and-running-projects-in-unreal-engine)
   with the Mac target, the explicit map and matching host SDK. Launch the
   resulting app without editor/Python. No Nanite, ray tracing or store services
   are required by this diagnostic scope.
4. For actual native timings use 720p, 30 s warm-up and a 150 s foreground drive
   with motion. Record p95/p99/worst and >50 ms hitches on M3 and independently
   on M1. The 16.67 ms target is not a measured result.

## Asset and tool ledger

| Item | Checked | Still pending in UE |
| --- | --- | --- |
| Lower Gorge | Canonical 242 stations, 484 vertices, 482 triangles. Source geometry and upward normals checked in Blender. Hash, axes and exact level spawn now also checked offline. | Unreal import, collision in play, terrain beyond road, rain and ford water. |
| Ridgeglass 34 | Original Blender coach and right-hand eye/axle pivots checked offline. Earlier source proof used 64,460 triangles; the separate newer pass6 proof has 64,364. | Pivot-preserving Unreal import, Chaos collision and live gauges, lights and controls. |
| Houdini / Substance 3D | No native assets for this starter generated by those tools. No installs performed. | Optional future offline terrain/material authoring. |
| Unity | Separate engine alternative; no role in this UE build. | Evaluate only if needed, not as UE sign-off. |
| Audio and game systems | No native runtime implementation verified here. | Code-made sounds, missions, hazard/traffic AI, water and packaging. |

Neither an Unreal package nor an M1/M3 performance result exists from this work.
