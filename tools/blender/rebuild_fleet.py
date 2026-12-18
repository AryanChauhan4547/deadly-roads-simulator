"""Rebuild the DEADLY ROADS fleet inside Blender and export GLB.

Usage (Blender 4.x):
  blender --background --python tools/blender/rebuild_fleet.py -- \
      [outdir] [id-substring-filter] [--blend]

  outdir defaults to /tmp/blender-fleet. Pass public/models to overwrite
  the shipped GLBs with Blender-exported ones.

Honesty note (Milestone 5): Blender was not installed on the build
machine and a downloaded Blender tarball was blocked by an
execution-risk check, so the shipped GLBs were produced by
tools/fleet/generate_fleet.py, NOT by Blender. This script imports that
same geometry core and rebuilds every vehicle as native Blender objects
— identical geometry, materials, generated textures, vertex colours and
node contract (body, wheel_a{i}_L/R) — so any model can be opened,
refined by hand in Blender and re-exported. Blender-exported files use
float positions/UVs (no KHR quantization), so they are somewhat larger
than the shipped ones; everything else matches.

Coordinate mapping: fleet GLB is +Y up, +Z forward, +X right. Blender is
+Z up; the glTF exporter (export_yup) maps Blender (x, y, z) to glTF
(x, z, -y), so fleet points are placed at Blender (x, -z, y) — vehicle
nose toward Blender -Y — and export back to +Z forward.
"""
import math
import os
import sys
import tempfile

import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
sys.path.insert(0, os.path.join(REPO, "tools", "fleet"))
import generate_fleet as gf  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SAVE_BLEND = "--blend" in argv
argv = [a for a in argv if a != "--blend"]
OUTDIR = argv[0] if len(argv) > 0 else "/tmp/blender-fleet"
FILTER = argv[1] if len(argv) > 1 else ""


def to_blender(p):
    return (p[0], -p[2], p[1])


def srgb_to_linear(c):
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
                 for v in c)


def load_images():
    tmp = tempfile.mkdtemp(prefix="deadly-roads-textures-")
    images = {}
    for name, data in gf.TEXTURES.items():
        path = os.path.join(tmp, name + ".png")
        with open(path, "wb") as f:
            f.write(data)
        img = bpy.data.images.load(path)
        img.name = name
        img.pack()
        images[name] = img
    return images


def make_material(mat, images):
    m = bpy.data.materials.new(mat.name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = srgb_to_linear(mat.color) + (1.0,)
    bsdf.inputs["Metallic"].default_value = mat.metallic
    bsdf.inputs["Roughness"].default_value = mat.roughness
    bsdf.inputs["Alpha"].default_value = mat.alpha
    if mat.alpha < 1.0:
        # Blender 4.2 renamed blend_method -> surface_render_method.
        for attr, value in (("surface_render_method", "BLENDED"),
                            ("blend_method", "BLEND")):
            try:
                setattr(m, attr, value)
            except (AttributeError, TypeError):
                pass
    if mat.emissive:
        bsdf.inputs["Emission Color"].default_value = \
            srgb_to_linear(mat.emissive) + (1.0,)
        bsdf.inputs["Emission Strength"].default_value = 1.0

    def tex_node(image_name, colorspace):
        node = nodes.new("ShaderNodeTexImage")
        node.image = images[image_name]
        node.image.colorspace_settings.name = colorspace
        node.extension = "REPEAT"
        return node

    if mat.albedo:
        tex = tex_node(mat.albedo, "sRGB")
        # Texture is near-white detail for tinted materials; multiply by
        # the base colour exactly like glTF baseColorFactor x texture.
        mix = nodes.new("ShaderNodeMixRGB")
        mix.blend_type = "MULTIPLY"
        mix.inputs["Fac"].default_value = 1.0
        mix.inputs["Color1"].default_value = srgb_to_linear(mat.color) + (1.0,)
        links.new(tex.outputs["Color"], mix.inputs["Color2"])
        links.new(mix.outputs["Color"], bsdf.inputs["Base Color"])
    if mat.mr:
        # glTF metallic-roughness: G = roughness, B = metallic. The
        # exporter recognises this Separate Color pattern.
        tex = tex_node("mr", "Non-Color")
        sep = nodes.new("ShaderNodeSeparateColor")
        links.new(tex.outputs["Color"], sep.inputs["Color"])
        for channel, socket, factor in (("Green", "Roughness", mat.roughness),
                                        ("Blue", "Metallic", mat.metallic)):
            mul = nodes.new("ShaderNodeMath")
            mul.operation = "MULTIPLY"
            mul.inputs[1].default_value = factor
            links.new(sep.outputs[channel], mul.inputs[0])
            links.new(mul.outputs["Value"], bsdf.inputs[socket])
    if mat.normal:
        tex = tex_node("normal", "Non-Color")
        nmap = nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.32
        links.new(tex.outputs["Color"], nmap.inputs["Color"])
        links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def build_object(name, geo, translation, materials):
    verts, faces, face_mats = [], [], []
    loop_uvs, loop_normals, vert_colors = [], [], []
    mat_order = []
    for mat_name, (pos, nor, uv, col, idx) in geo.by_mat.items():
        if mat_name not in mat_order:
            mat_order.append(mat_name)
        base = len(verts)
        for i in range(len(pos) // 3):
            verts.append(to_blender(pos[i * 3:i * 3 + 3]))
            vert_colors.append(tuple(col[i * 3:i * 3 + 3]) + (1.0,))
        for k in range(0, len(idx), 3):
            tri = idx[k:k + 3]
            faces.append(tuple(base + j for j in tri))
            face_mats.append(mat_order.index(mat_name))
            for j in tri:
                loop_uvs.append((uv[j * 2], uv[j * 2 + 1]))
                loop_normals.append(to_blender(nor[j * 3:j * 3 + 3]))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    for mat_name in mat_order:
        mesh.materials.append(materials[mat_name])
    for poly, mi in zip(mesh.polygons, face_mats):
        poly.material_index = mi
        poly.use_smooth = True
    uv_layer = mesh.uv_layers.new(name="UVMap")
    for loop, uv in zip(mesh.loops, loop_uvs):
        uv_layer.data[loop.index].uv = uv
    color_attr = mesh.color_attributes.new(name="Color", type="BYTE_COLOR",
                                           domain="POINT")
    for i, c in enumerate(vert_colors):
        color_attr.data[i].color = c
    mesh.color_attributes.active_color = color_attr
    try:
        mesh.normals_split_custom_set(loop_normals)
    except (AttributeError, RuntimeError):
        pass  # older/newer API: smooth shading still applies
    obj = bpy.data.objects.new(name, mesh)
    obj.location = to_blender(translation)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def export_glb(path):
    kwargs = {
        "filepath": path,
        "export_format": "GLB",
        "export_yup": True,
        "export_apply": True,
        "export_animations": False,
        "export_tangents": False,
        "export_materials": "EXPORT",
        "export_image_format": "AUTO",
    }
    # Drop kwargs this Blender version does not know.
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    kwargs = {k: v for k, v in kwargs.items() if k in props}
    bpy.ops.export_scene.gltf(**kwargs)


def main():
    images = None
    count = 0
    for entry, (cat, arch, L, W, H, axles, rng) in gf.catalog_entries():
        if FILTER and FILTER not in entry["id"]:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        if images is None:
            images = load_images()
        else:
            # Images were cleared by the factory reset; reload + repack.
            images = load_images()
        mats = gf.palette(entry["primaryColor"], entry["accentColor"])
        materials = {name: make_material(mat, images)
                     for name, mat in mats.items()}
        nodes = gf.vehicle_nodes(cat, arch, L, W, H, axles, rng)
        for name, geo, translation in nodes:
            build_object(name, geo, translation, materials)
        rel = entry["modelPath"].replace("models/", "", 1)
        out = os.path.join(OUTDIR, rel)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        export_glb(out)
        if SAVE_BLEND:
            bpy.ops.wm.save_as_mainfile(
                filepath=out.replace(".glb", ".blend"))
        count += 1
        print(f"exported {entry['id']} -> {out}")
    print(f"Blender fleet rebuild complete: {count} models -> {OUTDIR}")


if __name__ == "__main__":
    main()
