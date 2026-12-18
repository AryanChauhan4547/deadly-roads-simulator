# Native coach and build-host gates

Status: **Unreal 5.9.0 is the intended first production Editor**. UE 5.6.x is
retained for the offline-compatible level bootstrap if it passes the same
capability probe. No Unreal compile, editor import, playable coach, native
package or Mac timing has been verified in this checkout.

## A. Report, compile the Editor, then import

On an authorized Apple Silicon host, use the actual installed path, not a
Launcher label. Run from the clean repository root. The wrapper neither
installs nor switches tools and does not access an Epic account.

```sh
export UE_ROOT="/Users/Shared/Epic Games/UE_5.9" # replace if installed elsewhere
git rev-parse HEAD
git status --short
python3 native/ue5/Scripts/ue59_mac_host.py report
```

Save the result locally. Expect 5.9.0 for the first run, the engine changelist,
arm64, actual macOS, and whether the Editor binary, Mac build script and
toolchain are available. The [UE 5.9 release notes](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-engine-5-9-release-notes?application_version=5.9)
recommend Xcode 26.1.1; leave SDK acceptance to the installed version of Unreal
Build Tool. The report does not certify or alter the installed toolchain.

```sh
# Close other Editors of this worktree first; preserve the full UBT/UHT output.
python3 native/ue5/Scripts/ue59_mac_host.py compile-editor
# Supply the clean validated fixture-export directory from the README.
python3 native/ue5/Scripts/ue59_mac_host.py import-road \
  --inputs "$PWD/tests/artifacts/native/spike" \
  --import-report "$PWD/tests/artifacts/native/ue59-editor-road.json"
```

These are separate, opt-in commands. A compiler failure must stop the native
run; do not substitute an old binary. The import command launches the installed
full Editor with the [official Python script flag](https://dev.epicgames.com/documentation/en-us/unreal-engine/scripting-the-unreal-editor-using-python);
the Editor closes after the import script. It only accepts a new report path and
a clean generated-content directory. Confirm actual loaded version, matching
road hash, saved map and saved mesh. A successful UBT or Editor exit alone
does not certify gameplay. For an import-only diagnostic before the C++
toolchain is available, use a separate asset-only worktree from **ac8e1de6**
with the current bootstrap script and the Editor Scripting Utilities plugin
enabled. Unreal 5.6 in this separate route does not validate the production
target; do not copy older cooked assets into 5.9.

## B. Open the saved road in the Editor

Pin the source commit and retain report + generated GLB SHA, editor version,
clean level package path and real saved asset paths. Reopen the installed
Editor on `native/ue5/DeadlyRoadsParity.uproject` and open
`/Game/DRParityGenerated/L_Parity_LowerGorge` from Content Browser. The bootstrap refuses
unsupported engine lines or missing reflected methods before importing. Verify
the regenerated, gitignored Lower Gorge map opens in the same Editor, road
orientation and spawn match the offline plan, and the road collision supports
a pawn with no hidden roadside barrier. Existing road GLB contains positions/
indices and a flat material, not UVs or authored normals/tangents. Build the
first native wet material with world-space mapping rather than pretending the
browser texture bank is a native asset.

## C. First native coach drive in PIE

Use the previously compiled **DeadlyRoadsParityEditor** Development target.
The later package uses the distinct **DeadlyRoadsParity** game target. [Epic's 5.9 Xcode workflow](https://dev.epicgames.com/documentation/en-us/unreal-engine/using-modern-xcode-in-unreal-engine?application_version=5.9)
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
- For the smallest dry gate, duplicate the diagnostic level locally. Use one
  placed child Blueprint of the native coach pawn and set its Auto Possess
  Player to Player 0 only on that test instance. Do not spawn a second pawn.
  Assign the accepted skeletal FBX version and record its SHA. Use a
  Vehicle Animation Blueprint with Wheel Controller and a view camera
  **attached to the coach** at its recorded RHD eye offset, not the detached
  bootstrap camera. Author a torque curve and calibrate the provisional
  springs, drivetrain and brakes before opting the Blueprint's movement into
  Chaos; no browser spring numbers are assumed to have the same units.
- Confirm the same run without the authoring opt-in cannot simulate. Then opt
  in and capture one uninterrupted dry 30–60 s run at the Lower Gorge approach:
  (1) valid ground contacts for all four wheels while the settled coach is still;
  (2) driver input accelerates it at least one wheelbase, the front joints visibly
  steer, all wheels roll, and the camera remains in the cab; (3) hold the service
  brake two seconds from a stop without selecting reverse or applying negative
  drive torque; (4) deliberate separate reverse input really selects reverse.
  A brief rollback from grade is not itself a reverse-gear event. Record
  contact states, gear, speed, position and a cab recording. Distinguish a
  blocked input path from a simulation failure.
- Establish wheel and cab proof first. Wet physical materials, native audio/UI,
  terrain beyond the diagnostic strip, and loose soil/Niagara remain
  independent opt-in gates. No passing bays, collision walls or new road
  dimensions are added by this runbook.

## D. Only then package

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
