"""Studio-render fleet GLBs in Blender for visual QA.

Usage (Blender 4.x):
  blender --background --python tools/blender/render_fleet_samples.py -- \
      [outdir] [model.glb ...]

Defaults: renders a truck, bus and tractor sample from public/models
into docs/graphics-overhaul/screenshots/m5-vehicle-blender-*.png.
These are Blender studio renders of the shipped GLBs, not in-game
screenshots.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUTDIR = argv[0] if argv else os.path.join(
    REPO, "docs", "graphics-overhaul", "screenshots")
MODELS = argv[1:] or [
    os.path.join(REPO, "public", "models", "trucks",
                 "truck-01-cabover-cargo.glb"),
    os.path.join(REPO, "public", "models", "buses",
                 "bus-01-alpine-coach.glb"),
    os.path.join(REPO, "public", "models", "tractors",
                 "tractor-16-front-loader.glb"),
]


def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 800
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("Studio")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.16, 0.19, 0.24, 1.0)
    bg.inputs["Strength"].default_value = 0.65
    scene.world = world
    # Key sun + fill area light.
    sun_data = bpy.data.lights.new("Sun", "SUN")
    sun_data.energy = 3.2
    sun_data.angle = 0.35
    sun = bpy.data.objects.new("Sun", sun_data)
    sun.rotation_euler = (math.radians(52), 0, math.radians(38))
    scene.collection.objects.link(sun)
    area_data = bpy.data.lights.new("Fill", "AREA")
    area_data.energy = 900
    area_data.shape = "RECTANGLE"
    area_data.size = 9
    area_data.size_y = 4
    area = bpy.data.objects.new("Fill", area_data)
    area.location = (-7, -6, 7)
    area.rotation_euler = (math.radians(58), 0, math.radians(-42))
    scene.collection.objects.link(area)
    # Ground disc.
    bpy.ops.mesh.primitive_circle_add(radius=16, fill_type="NGON",
                                      location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.name = "Ground"
    mat = bpy.data.materials.new("Ground")
    mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"] \
        .default_value = (0.10, 0.11, 0.12, 1.0)
    mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"] \
        .default_value = 0.95
    ground.data.materials.append(mat)
    return scene


def frame_camera(scene, objects):
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for obj in objects:
        if obj.type != "MESH":
            continue
        for corner in obj.bound_box:
            world = obj.matrix_world @ Vector(corner)
            mins = Vector(map(min, mins, world))
            maxs = Vector(map(max, maxs, world))
    centre = (mins + maxs) / 2
    centre.z = maxs.z * 0.42
    extent = max(maxs.x - mins.x, maxs.y - mins.y, maxs.z - mins.z)
    # Front three-quarter: fleet nose is Blender -Y after glTF import
    # (glTF +Z forward maps to Blender -Y... importer places +Z-forward
    # models facing -Y in Blender). Camera at (+X, -Y) sees nose+side.
    direction = Vector((0.62, -1.0, 0.42)).normalized()
    cam_data = bpy.data.cameras.new("Camera")
    cam_data.lens = 42
    cam = bpy.data.objects.new("Camera", cam_data)
    cam.location = centre + direction * extent * 1.55
    look = centre - cam.location
    cam.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam


def main():
    os.makedirs(OUTDIR, exist_ok=True)
    for model in MODELS:
        scene = setup_scene()
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=model)
        imported = [o for o in bpy.data.objects if o not in before]
        frame_camera(scene, imported)
        name = os.path.splitext(os.path.basename(model))[0]
        out = os.path.join(OUTDIR, f"m5-vehicle-blender-{name}.png")
        scene.render.filepath = out
        bpy.ops.render.render(write_still=True)
        print(f"rendered {model} -> {out}")


if __name__ == "__main__":
    main()
