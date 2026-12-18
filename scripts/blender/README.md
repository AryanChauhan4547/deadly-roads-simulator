# Ridgeglass 34 • procedural mountain coach

A new, brand-free four-wheel coach design for **DEADLY ROADS**. The live game's Sherpa spec supplies dimensions, axle centres and passenger capacity, not third-party styling. All body profiles, wheel wells, spun wheel sections, glass panes, mirrors, light optics, window surrounds, 34 seats, RHD cockpit, analog dials, physical route lettering, and the gloved driver are created by Python. Original fjord/porcelain/copper paint. No logo, external image/model, texture, HDRI, commercial vehicle CAD, downloaded font or network access.

**Scope:** portable authoring asset, not a replacement for the current gameplay vehicle, collision mesh, steering/physics implementation, simulated mirror, functional door or approved performance LOD. Lamps have emissive geometry, not physical beam lights in the GLB. Gauges and steering pivots are animatable; digital glyphs, hands and shell are posed at rest. The tach scale is in hundreds of rpm. The four evidence images are neutral studio renders from the same generated geometry, not in-game captures or benchmarks.

![Four studio views of the original Ridgeglass coach](../../docs/gameplay/ridgeglass-four-views.jpg)

## Build from scratch

Tested with **Blender 4.3.2** on Linux, CPU Cycles; Python **3.12** for validation/packaging. No game dependencies, network assets or add-ons are needed. Set `BLENDER` to an executable if it isn't on PATH. On macOS the usual app executable is `/Applications/Blender.app/Contents/MacOS/Blender`. On Windows use Blender's `blender.exe` in place of the shell variable and quote file paths. Run at the repository root:

```sh
BLENDER=blender
OUT="$PWD/coach-proof"
mkdir -p "$OUT"

"$BLENDER" -b -t 3 --python-exit-code 1 \
  -P scripts/blender/build_mountain_coach.py -- \
  --output "$OUT" --views front,driver,rear,side --width 960 --samples 48 --threads 3 --blend

python3 scripts/blender/inspect_coach.py "$OUT/ridgeglass-34.glb" --json "$OUT/manifest.json"

"$BLENDER" -b -t 1 --python-exit-code 1 \
  -P scripts/blender/smoke_coach_rig.py -- "$OUT/ridgeglass-34.glb"

# Pillow >=10.1 generates the PNG contact sheet (the model itself uses only Blender).
python3 scripts/blender/package_coach.py "$OUT" --standalone --pack
```

**`$OUT/ridgeglass-coach-kit.zip`** contains generator, validator, rig test, instructions, model, four renders and offline gallery. When `--blend` is used, the ZIP also includes an editable Blender studio scene under `source/`. Open **`$OUT/ridgeglass-gallery.html`** directly: it contains compact full-resolution JPEG previews, the GLB download and manifest, and needs no server. The ZIP preserves all four lossless PNGs. The smaller `index.html` expects the adjacent PNGs and GLB; open it locally, or run `python3 -m http.server 8000 --bind 127.0.0.1 --directory "$OUT"` and visit `http://localhost:8000`. Selecting a plate opens a larger view; arrow keys move between angles and Escape closes. Without Pillow use `package_coach.py "$OUT" --no-sheet --standalone` (still generates the gallery, minus the contact sheet).

For a fast geometry-only pass, replace the view list with `--views none`. Add `--blend` for an editable `.blend` including the proof studio. `--width 600 --samples 6` is a noisy framing draft, not a final image. Studio camera, light cards, backdrop and plane are created **after GLB export**, so are never baked into the vehicle. The generator resets the open Blender scene; run it in a new headless process as above, not inside an unsaved project.

## Verified export and rig contract

| Property | Measured or authored value |
| --- | --- |
| Exported indexed triangles (all visible vehicle mesh instances) | **59,560** |
| Exported POSITION records across material primitives | 70,772 (not welded geometric points) |
| Nodes / mesh instances / material primitives | 25 / 11 / 76 |
| Size | 2,043,692 bytes in this Blender 4.3.2 export |
| Envelope with mirrors, measured from transformed exported POSITION values | 3.036 m wide × 3.200 m tall × 10.215 m long |
| Main body design target (excluding mirrors) | 2.48 m wide; small exterior arches/hardware protrude |
| Wheelbase / track / tire radius | 5.30 / 2.04 / 0.52 m |
| Materials / image textures / external buffers | 29 / 0 / 0 |
| Seats | 8 four-seat rows + one two-seat front row + separate driver |

- Origin: longitudinal centreline/axle midpoint, at ground height, in metres. Blender **+X right, +Y forward, +Z up**; glTF **+X right, +Y up, −Z forward**. The game uses a left-handed world: apply the glTF loader's configured handedness conversion once and verify orientation before binding the gameplay rig.
- `Steer_FL` / `Steer_FR`: front-left / front-right wheel centre. Blender positions `(-1.02, 2.65, 0.52)`, `(1.02, 2.65, 0.52)`; glTF `(±1.02, 0.52, -2.65)`. Yaw about local **+Z Blender / +Y glTF**. Left/right steering angles are independent.
- `Roll_FL` / `Roll_FR` are local-origin children of those steering pivots. `Roll_RL` / `Roll_RR` are direct children of `Ridgeglass34` at glTF `(±1.02, 0.52, +2.65)`. All four spin about **local X**; at forward speed and zero slip, signed angle changes by `-distanceM / 0.52` radians. Keep suspension translation on the pivot, not a global mesh origin.
- `Cab_SteeringWheel`, `Needle_Speed`, `Needle_RPM` have modelled geometry children and centred pivots. Preserve the neutral tilt. Apply rotation in **local Blender Y / corresponding negative glTF Z**, not global yaw. The gauge artwork is zeroed at rest. Use the simulation's telemetry and update the digital glyphs when integrating; no baked speed animation.
- The **3.036 m mirror envelope exceeds a 2.8 m minimum lane**, unlike the 2.48 m design body. Do not silently replace the chassis collider width with the entire GLB AABB, widen the route, or declare a pass safe for mirrors merely because the body fits. Handle mirror clearance separately when integrating.
- `DriverFigure` is separate and may be hidden for another avatar. Studio camera eye is at Blender `(0.625, 3.635, 2.215)`. Static posed fingers are not hand IK. Choose a nearby eye position and test windscreen/interior occlusion if replacing the runtime cabin.
- `inspect_coach.py` parses the delivered GLB's JSON/BIN chunks, verifies bounds/indices/normals, actual triangle totals, wheel hierarchy/pivot positions, blended glass, emission and no external images/buffers or studio cameras. It emits a SHA-256 manifest. The independent Blender re-import test applies **24°/20° front steer** and **90° roll on all four**: marked tire points move; all hub centres stay put; rear axles remain straight; dashboard and steering pivots stay centred.

The same geometry-only build repeated byte-identically in Blender 4.3.2 (SHA-256 `32be3557bcbfce0bd51f179c4c87439f69ac11f3d4da81c84f57f4cbe2b768da`). Other exporter versions can serialise differently. To test the regular and single-file galleries with the repository’s Playwright dev dependency and Chromium installed, run `node scripts/blender/smoke_gallery.cjs "$OUT"` (optional `CHROMIUM_BIN` selects an executable). This exercises all four images, modal keyboard navigation, desktop/mobile geometry, the actual GLB download hash and zero remote requests.

The 59.6k-triangle, 76-material-primitive fully populated cabin is a **near-view prototype**, not an instruction to instance it across traffic or claim 60 FPS. Build separate exterior-only/traffic LODs, atlas/batch materials, profile translucent glass ordering and measure on real mobile/M1 hardware before switching the default game rig. No graphics/performance claim follows from the studio proof.
