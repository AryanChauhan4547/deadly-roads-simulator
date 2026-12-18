# Lower Gorge | Unity Web geometry parity spike

Unreal remains the production game. This isolated Unity 6 Built-in Render Pipeline project consumes its **same original road strip** to support a future browser comparison. No second gameplay implementation or asset-store dependencies. This starter is not a playable build or a visual submission.

## Generate (from repo root)

With this repository's existing Node dependencies and Python 3 available:

1. `node scripts/export-native-fixture.mjs`
2. `python3 native/unity-web/prepare.py`
3. `python3 -m unittest discover -s native/unity-web -p 'test_prepare.py' -v`

The Python adapter uses the existing native exporter at parity revision `7ab1bad`. It pins both the original fixture and GLB SHA-256, extracts the exact indexed surface, mirrors glTF Z and reverses each triangle. No road widening, resampling, barriers or fallback geometry. Unity metres are (UE Y, UE Z, UE X) / 100. The generated JSON is editor-only and reproducible.

## Verify on a Unity-equipped build host

Select this `native/unity-web` folder as the project. The project marker targets Unity 6 (6000.0.87f1). Editor and Web Build Support are not bundled. Use an already licensed Unity build host, not the player's computer. Do not publish the development scene.

- Choose **Deadly Roads → Parity → Bake Lower Gorge survey scene**. Open the newly selected scene to inspect the upward-facing road, its shared visual/collision mesh and a survey camera at the route spawn. No dirty scene is replaced.
- For a **static** local browser build, activate the Web build target in Build Profiles, then choose **Deadly Roads → Parity → Build static Web survey (local only)**. It writes a new local directory under Builds and does not deploy it. A local batch host can use `"$UNITY_EDITOR" -batchmode -nographics -quit -projectPath "$PWD/native/unity-web" -buildTarget WebGL -executeMethod DeadlyRoads.UnityWeb.LowerGorgeParity.BuildWeb -logFile -`.
- Save Editor console/build logs and verify that the camera sees the road locally before asserting import or rendering. A static camera cannot validate steering, terrain realism, sound or driving frame time.

## What was checked without Unity

242 measured cross-sections, 484 vertices / 482 upward-facing triangles; 1,195 m chainage; spawn (1.47423, 0.78647, 19.91684) m, yaw +4.19381°; measured road bounds x [-2.09219, 97.95972], y [0, 108], z [-0.18091, 1170] m. Ford depths are authored metadata only, not simulated water. Independent tests check every edge/width, topology, bounds, elevation, spawn, source hash rejection and the payload digest pinned by the C# importer.

No Unity install or license activation, C# compile, scene import, Web export, driving, art or Apple Silicon performance test was run for this source handoff. A survey mesh is not the requested production mountain environment. No FPS or deployment claim; the M1/M3 driving acceptance gates remain open.

[Unity BuildPipeline.BuildPlayer](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/BuildPipeline.BuildPlayer.html)

[Unity 6.0 release used for the project marker](https://unity.com/releases/editor/whats-new/6000.0.87f1)
