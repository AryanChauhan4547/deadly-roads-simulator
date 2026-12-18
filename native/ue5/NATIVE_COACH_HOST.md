# Native coach and build-host gates

Status: **Unreal 5.9.0 is the intended first production Editor**. UE 5.6.x is
retained for the offline-compatible level bootstrap if it passes the same
capability probe. No Unreal compile, editor import, playable coach, native
package or Mac timing has been verified in this checkout.

## Report the engine and host before changing anything

Use an authorized host with its already available Editor. These commands report
versions and launch no installer. Do not infer the active version from a Launcher
label or run a different Unreal version against generated assets.

```sh
git rev-parse HEAD
git status --short
uname -m
sw_vers                         # On the Mac only.
python3 - "$UE_ROOT/Engine/Build/Build.version" <<'PY'
import json, sys
from pathlib import Path
v = json.loads(Path(sys.argv[1]).read_text())
print(f"Installed UE: {v['MajorVersion']}.{v['MinorVersion']}.{v['PatchVersion']}; "
      f"changelist: {v.get('Changelist', 'unknown')}")
assert (v['MajorVersion'], v['MinorVersion']) == (5, 9), "Select the actual UE 5.9 install"
PY
```

The [UE 5.9 release notes](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-engine-5-9-release-notes?application_version=5.9)
list Xcode 26.1.1 as recommended; their minimum differs for non-App-Store and
Mac App Store builds. Check the actual host's `xcodebuild -version`,
`xcode-select -p`, and `xcrun --sdk macosx --show-sdk-version` before attempting
a compile or package. Do not install, switch developer tools or request signing
credentials automatically. This is a C++ project now: **a clean Editor launch
with this branch may need UBT to build its Editor target first**. To isolate
import from the C++ gate, run the unchanged asset-only parent **ac8e1de6** code
with this branch's version-checking bootstrap script under the exact same
reported Editor in a separate working copy; import commands are in the README.
Do not copy older-version cooked assets from 5.6 into the 5.9 production build.

## Stage A: actual UE import, before packaging

Pin the source commit and retain report + generated GLB SHA, editor version,
clean level package path and real saved asset paths. The bootstrap refuses
unsupported engine lines or missing reflected methods before importing. Verify
the regenerated, gitignored Lower Gorge map opens in the same Editor, road
orientation and spawn match the offline plan, and the road collision supports
a pawn with no hidden roadside barrier. Existing road GLB contains positions/
indices and a flat material, not UVs or authored normals/tangents. Build the
first native wet material with world-space mapping rather than pretending the
browser texture bank is a native asset.

## Stage B: UBT compile and real coach in PIE

On the authorized 5.9 host after confirming the active toolchain, generate
project files or build the **DeadlyRoadsParityEditor** Development target and
retain UBT/UHT output. This is distinct from the package's **DeadlyRoadsParity**
game target. [Epic's 5.9 Xcode workflow](https://dev.epicgames.com/documentation/en-us/unreal-engine/using-modern-xcode-in-unreal-engine?application_version=5.9)
and [5.9 Chaos vehicle setup](https://dev.epicgames.com/documentation/en-us/unreal-engine/how-to-set-up-vehicles-in-unreal-engine?application_version=5.9)
describe these editor-side steps.

- Use a skeletal export of the original coach, not the visual GLB empties.
  Import root at ground datum, +X forward/+Y right/+Z up, with separately centered
  `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr` bones. Weight each visible wheel
  rigidly to its own joint. A 0 cm additional offset means the bone is the centre.
- Bind a dedicated Physics Asset to its root with actual hull collision. Do not
  use the visual exterior/mirror envelope as the collider or add duplicate
  primitive/wheel collision blindly. Confirm tyre contact geometry and ground
  trace behavior in Editor.
- **ADeadlyRoadsCoachPawn** uses `ChaosVehicles` and exports an explicit binding
  validator and the documented [Chaos readiness hook](https://dev.epicgames.com/documentation/en-us/unreal-engine/API/Plugins/ChaosVehicles/UChaosWheeledVehicleMovementComp-). AWD is explicit, reverse-as-brake is disabled, and a named root body without simple geometry is rejected. Authoring physics and auto-possession default off. Verify the four
  slots before enabling the rig and wiring the GameMode/player, Enhanced Input
  and the RHD camera/animations. The repository does not assign a skeletal asset,
  calibrate the torque curve, spring rate, damping, braking forces or differential split,
  generate controls, or bind the coach to the diagnostic map.
- Verify real frame-by-frame contact, wheel rotation, steering and loaded brake/
  intentional reverse behavior on the grade. Inspect the RHD cab while moving.
  Recording debug transforms from an asset or test cannot replace this.
- Keep wet ground, actual Chaos contact, native audio/UI, and loose-soil/Niagara
  features separately gated until this coach drives. Do not call the native demo
  playable from the diagnostic scene or exported dimensions alone.

## Stage C: only then package

Set the regenerated saved map as Game Default Map; cook it explicitly. Use the
[5.9 packaging guide](https://dev.epicgames.com/documentation/en-us/unreal-engine/packaging-your-project?application_version=5.9)
for Development Mac, explicitly intended **arm64**, with compatible host tools.
Record toolchain, target, map list and package build identifier. Verify the
executable architecture (for example with `file` or `lipo -archs`), launch it
without Editor/Python, and confirm the specified map, coach, live input and cab.
Only then perform measured 150-second hardware drives; M3 does not certify M1.

## Repository-only checks

```sh
python3 native/ue5/Scripts/export_coach_contract.py --check
python3 -m unittest discover -s native/ue5/Scripts -v
c++ -std=c++17 -Wall -Wextra -Werror -pedantic \
  -I native/ue5/Source/DeadlyRoadsRuntime/Public native/ue5/Tests/CoachGeometry.test.cpp \
  -o /tmp/dr-coach-geometry-test && /tmp/dr-coach-geometry-test
```

The C++ test checks generated source dimensions without loading Unreal. It is not
a UBT/UHT build, collision simulation, UE editor execution, or packaging proof.
