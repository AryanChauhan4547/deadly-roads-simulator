#!/usr/bin/env python3
"""DEADLY ROADS fleet generator: 50 trucks + 50 buses + 50 tractors.

Original parametric models exported as real GLB (glTF 2.0 binary, PBR
metallic-roughness). Blender is not required; tools/blender/rebuild_fleet.py
rebuilds the same parametric fleet inside Blender from catalog.json.
Deterministic: seeded RNG, stable ordering, no timestamps in GLB payloads.
Coordinates: origin ground-center, +Y up, +Z forward, meters.
Wheel nodes: wheel_a{axle}_{L|R}, origin at wheel center, axle along X.
"""
import hashlib, json, math, os, random, struct, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "public", "models")

# ---------------------------------------------------------------- materials
def hexrgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4))

class Mat:
    def __init__(self, name, color, metallic=0.0, roughness=0.6, emissive=None, alpha=1.0):
        self.name, self.color, self.metallic, self.roughness = name, color, metallic, roughness
        self.emissive, self.alpha = emissive, alpha

def palette(primary, accent):
    p, a = hexrgb(primary), hexrgb(accent)
    return {
        "paint": Mat("paint", p, 0.25, 0.38),
        "accent": Mat("accent", a, 0.2, 0.45),
        "glass": Mat("glass", (0.05, 0.09, 0.12), 0.9, 0.12),
        "tyre": Mat("tyre", (0.02, 0.02, 0.02), 0.0, 0.95),
        "rim": Mat("rim", (0.55, 0.56, 0.58), 0.85, 0.35),
        "metal": Mat("metal", (0.32, 0.33, 0.35), 0.8, 0.45),
        "dark": Mat("dark", (0.07, 0.07, 0.08), 0.3, 0.8),
        "chrome": Mat("chrome", (0.8, 0.82, 0.85), 1.0, 0.15),
        "white": Mat("white", (0.92, 0.92, 0.9), 0.05, 0.5),
        "cargo": Mat("cargo", (0.45, 0.36, 0.24), 0.0, 0.85),
        "tarp": Mat("tarp", (0.16, 0.28, 0.2), 0.0, 0.9),
        "wood": Mat("wood", (0.42, 0.3, 0.18), 0.0, 0.85),
        "light_head": Mat("light_head", (1.0, 0.95, 0.8), 0.1, 0.25, emissive=(1.0, 0.9, 0.65)),
        "light_tail": Mat("light_tail", (0.7, 0.05, 0.05), 0.1, 0.3, emissive=(0.8, 0.04, 0.04)),
        "light_amber": Mat("light_amber", (0.9, 0.5, 0.05), 0.1, 0.3, emissive=(0.9, 0.45, 0.03)),
        "seat": Mat("seat", (0.25, 0.16, 0.3), 0.0, 0.9),
    }

# ---------------------------------------------------------------- geometry
class Geo:
    """Accumulates triangles per material for one node."""
    def __init__(self):
        self.by_mat = {}  # mat name -> [positions, normals, indices]
    def _slot(self, mat):
        return self.by_mat.setdefault(mat, [[], [], []])
    def tri(self, mat, a, b, c):
        pos, nor, idx = self._slot(mat)
        ux, uy, uz = b[0]-a[0], b[1]-a[1], b[2]-a[2]
        vx, vy, vz = c[0]-a[0], c[1]-a[1], c[2]-a[2]
        nx, ny, nz = uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx
        ln = math.sqrt(nx*nx+ny*ny+nz*nz) or 1.0
        base = len(pos) // 3
        for p in (a, b, c):
            pos.extend(p); nor.extend((nx/ln, ny/ln, nz/ln))
        idx.extend((base, base+1, base+2))
    def quad(self, mat, a, b, c, d):
        self.tri(mat, a, b, c); self.tri(mat, a, c, d)
    def box(self, mat, cx, cy, cz, sx, sy, sz, taper=0.0):
        """Box, optionally tapering the top face inward (bevel look)."""
        x0, x1, y0, y1, z0, z1 = cx-sx/2, cx+sx/2, cy-sy/2, cy+sy/2, cz-sz/2, cz+sz/2
        tx, tz = sx*taper/2, sz*taper/2
        b = [(x0,y0,z0),(x1,y0,z0),(x1,y0,z1),(x0,y0,z1)]
        t = [(x0+tx,y1,z0+tz),(x1-tx,y1,z0+tz),(x1-tx,y1,z1-tz),(x0+tx,y1,z1-tz)]
        self.quad(mat, b[3], b[2], b[1], b[0])          # bottom
        self.quad(mat, t[0], t[1], t[2], t[3])          # top
        self.quad(mat, b[0], b[1], t[1], t[0])          # rear
        self.quad(mat, b[2], b[3], t[3], t[2])          # front
        self.quad(mat, b[1], b[2], t[2], t[1])          # right
        self.quad(mat, b[3], b[0], t[0], t[3])          # left
    def prism(self, mat, profile, width, xoff=0.0):
        """Extrude (z,y) profile across X. Profile CCW seen from +X."""
        x0, x1 = xoff-width/2, xoff+width/2
        n = len(profile)
        for i in range(n):
            z_a, y_a = profile[i]; z_b, y_b = profile[(i+1) % n]
            self.quad(mat, (x0,y_a,z_a), (x1,y_a,z_a), (x1,y_b,z_b), (x0,y_b,z_b))
        # caps (fan; profiles used here are convex-ish)
        for i in range(1, n-1):
            z0,y0 = profile[0]; za,ya = profile[i]; zb,yb = profile[i+1]
            self.tri(mat, (x1,y0,z0), (x1,ya,za), (x1,yb,zb))
            self.tri(mat, (x0,y0,z0), (x0,yb,zb), (x0,ya,za))
    def cyl(self, mat, cx, cy, cz, radius, length, axis="z", seg=10, r2=None):
        r2 = radius if r2 is None else r2
        def pt(r, ang, off):
            c, s = math.cos(ang)*r, math.sin(ang)*r
            if axis == "z": return (cx+c, cy+s, cz+off)
            if axis == "x": return (cx+off, cy+c, cz+s)
            return (cx+c, cy+off, cz+s)
        for i in range(seg):
            a0, a1 = i/seg*2*math.pi, (i+1)/seg*2*math.pi
            self.quad(mat, pt(radius,a0,-length/2), pt(radius,a1,-length/2),
                      pt(r2,a1,length/2), pt(r2,a0,length/2))
            self.tri(mat, pt(0,0,-length/2), pt(radius,a1,-length/2), pt(radius,a0,-length/2))
            self.tri(mat, pt(0,0,length/2), pt(r2,a0,length/2), pt(r2,a1,length/2))
    def lathe_x(self, mat, profile, seg=20):
        """Revolve (x, radius) profile around X axis (wheel tyre)."""
        for j in range(len(profile)-1):
            x_a, r_a = profile[j]; x_b, r_b = profile[j+1]
            for i in range(seg):
                a0, a1 = i/seg*2*math.pi, (i+1)/seg*2*math.pi
                p = lambda x, r, a: (x, math.cos(a)*r, math.sin(a)*r)
                self.quad(mat, p(x_a,r_a,a0), p(x_a,r_a,a1), p(x_b,r_b,a1), p(x_b,r_b,a0))

def wheel_geo(radius, width, dual, rim_mat="rim", tread=True):
    g = Geo()
    w = width * (1.9 if dual else 1.0)
    hw = w/2
    prof = [(-hw, radius*0.55), (-hw, radius*0.88), (-hw*0.82, radius*0.99),
            (0, radius), (hw*0.82, radius*0.99), (hw, radius*0.88), (hw, radius*0.55)]
    g.lathe_x("tyre", prof, seg=16)
    if tread:  # chevron-ish tread lugs
        n = 14
        for i in range(n):
            a = i/n*2*math.pi
            y, z = math.cos(a)*radius*1.005, math.sin(a)*radius*1.005
            g.box("tyre", 0, y, z, w*0.92, radius*0.07, radius*0.17)
    # rim dish + hub + lug nuts both faces
    for s in (-1, 1):
        g.cyl(rim_mat, s*hw*0.92, 0, 0, radius*0.54, width*0.16, axis="x", seg=14)
        g.cyl("dark", s*hw*0.98, 0, 0, radius*0.2, width*0.2, axis="x", seg=12)
        for i in range(6):
            a = i/6*2*math.pi
            g.box("metal", s*hw*1.0, math.cos(a)*radius*0.34, math.sin(a)*radius*0.34,
                  width*0.14, radius*0.1, radius*0.1)
    return g

# ---------------------------------------------------------------- GLB writer
def write_glb(path, nodes, mats):
    """nodes: [(name, Geo, translation)] ; mats: dict name->Mat"""
    mat_names = []
    for _, g, _ in nodes:
        for m in g.by_mat:
            if m not in mat_names: mat_names.append(m)
    bin_chunks, buffer_views, accessors, meshes, gltf_nodes = [], [], [], [], []
    offset = 0
    def add_accessor(data, comp_type, acc_type, count, minmax=None, target=34962):
        nonlocal offset
        raw = struct.pack("<%d%s" % (len(data), {5126:"f",5125:"I",5123:"H"}[comp_type]), *data)
        pad = (-len(raw)) % 4
        bin_chunks.append(raw + b"\0"*pad)
        buffer_views.append({"buffer":0, "byteOffset":offset, "byteLength":len(raw), "target":target})
        offset += len(raw) + pad
        acc = {"bufferView":len(buffer_views)-1, "componentType":comp_type,
               "count":count, "type":acc_type}
        if minmax: acc["min"], acc["max"] = minmax
        accessors.append(acc)
        return len(accessors)-1
    for name, g, trans in nodes:
        prims = []
        for m in mat_names:
            if m not in g.by_mat: continue
            pos, nor, idx = g.by_mat[m]
            # weld duplicate vertices (flat-shaded soup -> indexed mesh)
            seen={}; wpos=[]; wnor=[]; widx=[]
            for vi in idx:
                key=(round(pos[vi*3],4),round(pos[vi*3+1],4),round(pos[vi*3+2],4),
                     round(nor[vi*3],3),round(nor[vi*3+1],3),round(nor[vi*3+2],3))
                j=seen.get(key)
                if j is None:
                    j=len(wpos)//3; seen[key]=j
                    wpos.extend(pos[vi*3:vi*3+3]); wnor.extend(nor[vi*3:vi*3+3])
                widx.append(j)
            pos,nor,idx=wpos,wnor,widx
            mins = [min(pos[i::3]) for i in range(3)]
            maxs = [max(pos[i::3]) for i in range(3)]
            pa = add_accessor(pos, 5126, "VEC3", len(pos)//3, (mins, maxs))
            na = add_accessor(nor, 5126, "VEC3", len(nor)//3)
            ia = add_accessor(idx, 5123 if max(idx) < 65535 else 5125, "SCALAR", len(idx), target=34963)
            prims.append({"attributes":{"POSITION":pa, "NORMAL":na},
                          "indices":ia, "material":mat_names.index(m)})
        meshes.append({"name":name, "primitives":prims})
        node = {"name":name, "mesh":len(meshes)-1}
        if trans != (0,0,0): node["translation"] = list(trans)
        gltf_nodes.append(node)
    gltf_mats = []
    for m in mat_names:
        mt = mats[m]
        gm = {"name":m, "pbrMetallicRoughness":{
            "baseColorFactor":[*mt.color, mt.alpha],
            "metallicFactor":mt.metallic, "roughnessFactor":mt.roughness},
            "doubleSided":True}
        if mt.emissive: gm["emissiveFactor"] = list(mt.emissive)
        if mt.alpha < 1: gm["alphaMode"] = "BLEND"
        gltf_mats.append(gm)
    root = len(gltf_nodes)
    gltf_nodes.append({"name":"root", "children":list(range(root))})
    doc = {"asset":{"version":"2.0","generator":"DEADLY ROADS fleet generator (original parametric models)"},
           "scene":0, "scenes":[{"nodes":[root]}],
           "nodes":gltf_nodes, "meshes":meshes, "materials":gltf_mats,
           "accessors":accessors, "bufferViews":buffer_views,
           "buffers":[{"byteLength":offset}]}
    js = json.dumps(doc, separators=(",",":")).encode()
    js += b" " * ((-len(js)) % 4)
    bin_data = b"".join(bin_chunks)
    total = 12 + 8 + len(js) + 8 + len(bin_data)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack("<II", len(bin_data), 0x004E4942)); f.write(bin_data)
    return total

# ---------------------------------------------------------------- shared parts
def chassis(g, L, W, frame_y, axles, tank=True):
    for sx in (-W*0.26, W*0.26):
        g.box("dark", sx, frame_y, 0, 0.14, 0.26, L*0.92)
    for ax in axles:
        z, r = ax["zOffsetM"], ax["wheelRadiusM"]
        g.cyl("metal", 0, r, z, 0.09, ax["trackWidthM"], axis="x", seg=10)
        g.box("dark", 0, r, z, 0.34, 0.34, 0.34, taper=0.3)  # diff
        for sx in (-W*0.3, W*0.3):  # leaf springs
            g.box("metal", sx, r+0.22, z, 0.07, 0.06, 1.1)
    if tank:
        g.cyl("chrome", -W*0.38, frame_y-0.05, L*0.08, 0.3, 1.3, axis="z", seg=14)
        g.box("dark", W*0.38, frame_y-0.05, L*0.05, 0.4, 0.45, 0.9)  # battery box

def lights(g, W, y, z_front, z_rear, spread=0.36):
    for s in (-1, 1):
        g.cyl("chrome", s*W*spread, y, z_front, 0.14, 0.08, axis="z", seg=12)
        g.cyl("light_head", s*W*spread, y, z_front+0.05, 0.115, 0.04, axis="z", seg=12)
        g.box("light_amber", s*W*0.46, y, z_front, 0.1, 0.12, 0.05)
        g.box("light_tail", s*W*0.42, y-0.15, z_rear, 0.16, 0.22, 0.05)
        g.box("light_amber", s*W*0.42, y+0.05, z_rear, 0.16, 0.09, 0.05)

def mirrors(g, W, y, z):
    for s in (-1, 1):
        g.box("dark", s*(W/2+0.16), y+0.18, z, 0.34, 0.04, 0.04)
        g.box("dark", s*(W/2+0.3), y, z, 0.06, 0.42, 0.24)
        g.box("chrome", s*(W/2+0.26), y, z-0.02, 0.02, 0.36, 0.19)

def cab(g, W, z_front, cab_len, floor_y, roof_y, bonnet=False, snorkel=False, stack=False, bullbar=False):
    z_rear = z_front - cab_len
    if bonnet:
        hood_len = cab_len*0.42
        g.prism("paint", [(z_front, floor_y+0.15), (z_front, floor_y+0.95),
                          (z_front-hood_len, floor_y+1.12), (z_front-hood_len, floor_y+0.15)], W*0.92)
        g.box("dark", 0, floor_y+0.55, z_front+0.02, W*0.7, 0.55, 0.06)  # grille
        cz0 = z_front - hood_len
    else:
        cz0 = z_front
        g.box("dark", 0, floor_y+0.35, z_front+0.01, W*0.72, 0.5, 0.05)  # grille panel
    # cab shell: sloped windshield profile
    prof = [(cz0, floor_y), (cz0, roof_y-0.75), (cz0-0.42, roof_y),
            (z_rear, roof_y), (z_rear, floor_y)]
    g.prism("paint", prof, W)
    # windshield + side glass
    g.prism("glass", [(cz0+0.015, roof_y-0.78), (cz0-0.4, roof_y-0.03),
                      (cz0-0.52, roof_y-0.03), (cz0-0.12, roof_y-0.78)], W*0.88)
    for s in (-1, 1):
        g.box("glass", s*(W/2+0.012), roof_y-0.42, (cz0+z_rear)/2-0.1, 0.025, 0.62, cab_len*0.55)
        g.box("accent", s*(W/2+0.008), floor_y+0.32, (cz0+z_rear)/2, 0.02, 0.34, cab_len*0.92)  # stripe
        g.box("dark", s*(W/2+0.05), floor_y-0.28, cz0-0.35, 0.22, 0.07, 0.6)  # step
        g.box("dark", s*(W/2+0.02), floor_y+0.95, z_rear+0.28, 0.03, 0.05, 0.3)  # handle
    g.box("accent", 0, floor_y+0.08, z_front+0.06, W*1.0, 0.34, 0.14)  # bumper
    if bullbar:
        for sx in (-W*0.32, 0, W*0.32):
            g.cyl("metal", sx, floor_y+0.45, z_front+0.24, 0.045, 0.9, axis="y", seg=8)
        g.cyl("metal", 0, floor_y+0.85, z_front+0.24, 0.045, W*0.72, axis="x", seg=8)
        g.cyl("metal", 0, floor_y+0.2, z_front+0.24, 0.045, W*0.72, axis="x", seg=8)
    mirrors(g, W, roof_y-0.45, cz0-0.15)
    if snorkel:
        g.cyl("dark", W/2+0.09, (floor_y+roof_y)/2, cz0-0.25, 0.075, roof_y-floor_y, axis="y", seg=10)
        g.box("dark", W/2+0.09, roof_y+0.05, cz0-0.18, 0.18, 0.16, 0.3)
    if stack:
        g.cyl("chrome", -W/2+0.12, (floor_y+roof_y)/2+0.2, z_rear-0.14, 0.07, roof_y-floor_y+0.5, axis="y", seg=10)
    # roof marker lights
    for i in range(3):
        g.box("light_amber", (i-1)*W*0.24, roof_y+0.03, cz0-0.45, 0.09, 0.06, 0.06)
    return z_rear

# ---------------------------------------------------------------- archetypes
TRUCK_ARCH = ["cabover-cargo","bonneted-tipper","tanker","flatbed","crane","cement-mixer",
              "army-6x6","pickup","refrigerated","logging"]
BUS_ARCH = ["alpine-coach","city-bus","double-decker","minibus","school-bus","sleeper-coach",
            "electric-city","open-top-tour","staff-shuttle","articulated"]
TRACTOR_ARCH = ["utility","orchard-narrow","row-crop","front-loader","cabbed-heavy",
                "vintage","compact","equal-wheel-4wd","vineyard","construction"]

def truck_body(g, arch, L, W, H, axles, rng):
    frame_y = axles[-1]["wheelRadiusM"] + 0.42
    chassis(g, L, W, frame_y, axles)
    zf = L/2
    pickup = arch == "pickup"
    cab_len = L*(0.3 if pickup else rng.uniform(0.24, 0.3))
    roof = H*(0.82 if pickup else rng.uniform(0.78, 0.88))
    bonnet = arch in ("bonneted-tipper","army-6x6","pickup","logging","crane")
    z_cab_rear = cab(g, W, zf, cab_len, frame_y+0.18, roof, bonnet=bonnet,
                     snorkel=arch in ("army-6x6","logging") or rng.random()<0.3,
                     stack=rng.random()<0.55, bullbar=arch in ("army-6x6","logging","pickup"))
    bed_z0, bed_z1 = -L/2+0.15, z_cab_rear-0.18
    bed_len, bed_cz = bed_z1-bed_z0, (bed_z0+bed_z1)/2
    deck_y = frame_y+0.32
    if arch == "cabover-cargo":
        g.box("paint", 0, deck_y+(H-deck_y)/2-0.1, bed_cz, W*0.98, H-deck_y-0.15, bed_len, taper=0.04)
        for s in (-1,1):
            g.box("accent", s*(W*0.5), deck_y+0.5, bed_cz, 0.02, 0.4, bed_len*0.9)
            for i in range(5):
                g.box("metal", s*(W*0.5), deck_y+(H-deck_y)/2, bed_z0+bed_len*(i+0.5)/5, 0.025, H-deck_y-0.3, 0.06)
        g.box("dark", 0, deck_y+(H-deck_y)/2-0.1, bed_z0-0.02, W*0.9, H-deck_y-0.35, 0.05)
    elif arch == "refrigerated":
        g.box("white", 0, deck_y+(H-deck_y)/2-0.05, bed_cz, W*0.99, H-deck_y-0.05, bed_len)
        g.box("accent", 0, H-0.35, bed_cz, W*1.0, 0.35, bed_len*0.96)
        g.box("metal", 0, H-0.75, bed_z1+0.1, W*0.7, 0.55, 0.22)  # reefer unit
        for s in (-1,1):
            for i in range(6):
                g.box("metal", s*(W*0.5), deck_y+(H-deck_y)/2, bed_z0+bed_len*(i+0.5)/6, 0.02, H-deck_y-0.25, 0.04)
    elif arch == "bonneted-tipper":
        top = H-0.12
        g.prism("accent", [(bed_z1, deck_y), (bed_z1, top), (bed_z0, top), (bed_z0-0.25, deck_y)], W*0.98)
        g.box("cargo", 0, top-0.12, bed_cz, W*0.86, 0.3, bed_len*0.9, taper=0.35)  # gravel load
        for s in (-1,1):
            for i in range(4):
                g.box("dark", s*(W*0.5), (deck_y+top)/2, bed_z0+bed_len*(i+0.5)/4, 0.03, top-deck_y-0.1, 0.09)
        g.cyl("chrome", 0, deck_y+0.5, bed_z1-0.3, 0.11, 1.0, axis="y", seg=10)  # ram
    elif arch == "tanker":
        r = min(W*0.46, (H-deck_y)*0.52)
        g.cyl("chrome", 0, deck_y+r+0.05, bed_cz, r, bed_len, axis="z", seg=20)
        for i in range(4):
            g.cyl("accent", 0, deck_y+r+0.05, bed_z0+bed_len*(i+0.5)/4, r*1.015, 0.14, axis="z", seg=20)
        g.box("dark", 0, deck_y+2*r+0.12, bed_cz, 0.5, 0.12, bed_len*0.7)  # walkway
        for s in (-1,1):
            g.box("metal", s*W*0.42, deck_y+0.25, bed_cz, 0.08, 0.5, bed_len*0.8)
    elif arch == "flatbed":
        g.box("wood", 0, deck_y, bed_cz, W*0.99, 0.14, bed_len)
        for s in (-1,1):
            for i in range(4):
                g.box("metal", s*(W*0.48), deck_y+0.35, bed_z0+bed_len*(i+0.5)/4, 0.05, 0.7, 0.05)
            g.box("metal", s*(W*0.48), deck_y+0.68, bed_cz, 0.04, 0.05, bed_len)
        n = rng.randint(3, 5)
        for i in range(n):
            g.box(rng.choice(["cargo","tarp","wood"]), rng.uniform(-W*0.2,W*0.2),
                  deck_y+0.55, bed_z0+bed_len*(i+0.5)/n, W*rng.uniform(0.55,0.8), 0.95, bed_len/n*0.8, taper=0.08)
    elif arch == "crane":
        g.box("metal", 0, deck_y, bed_cz, W*0.95, 0.16, bed_len)
        g.cyl("accent", 0, deck_y+0.55, bed_z1-0.7, 0.42, 0.9, axis="y", seg=14)
        g.box("paint", 0, deck_y+1.15, bed_z1-0.7, W*0.55, 0.55, 1.1)
        # boom angled up-rear (segmented boxes along a slope)
        for i in range(6):
            t = i/6
            g.box("accent", 0, deck_y+1.35+t*(H-deck_y-1.5), bed_z1-1.0-t*bed_len*0.62,
                  W*(0.3-0.14*t), 0.34-0.12*t, bed_len*0.16)
        g.cyl("dark", 0, H-0.7, bed_z0+0.6, 0.02, 1.2, axis="y", seg=6)  # cable
        g.box("metal", 0, H-1.35, bed_z0+0.6, 0.22, 0.3, 0.22)  # hook block
        for s in (-1,1):
            g.box("metal", s*(W/2+0.35), deck_y-0.35, bed_z1-0.7, 0.7, 0.12, 0.3)
            g.box("dark", s*(W/2+0.62), deck_y-0.75, bed_z1-0.7, 0.12, 0.75, 0.12)
        g.box("cargo", 0, deck_y+0.5, bed_z0+0.8, W*0.7, 0.85, 1.4)
    elif arch == "cement-mixer":
        g.box("metal", 0, deck_y, bed_cz, W*0.9, 0.18, bed_len)
        drum_cz, drum_r = bed_cz+0.2, min(W*0.44, (H-deck_y)*0.5)
        g.cyl("white", 0, deck_y+drum_r+0.35, drum_cz, drum_r*0.45, bed_len*0.28, axis="z", seg=18, r2=drum_r)
        g.cyl("paint", 0, deck_y+drum_r+0.35, drum_cz-bed_len*0.3, drum_r, bed_len*0.34, axis="z", seg=18, r2=drum_r*0.5)
        for i in range(3):
            g.cyl("accent", 0, deck_y+drum_r+0.35, drum_cz-bed_len*(0.05+i*0.16), drum_r*1.02, 0.12, axis="z", seg=18)
        g.box("metal", 0, deck_y+0.9, bed_z0+0.25, W*0.5, 0.14, 1.1)  # chute
        g.cyl("dark", 0, deck_y+1.25, bed_z0+0.45, 0.34, 0.5, axis="z", seg=12, r2=0.2)  # hopper
    elif arch == "army-6x6":
        g.box("wood", 0, deck_y, bed_cz, W*0.98, 0.14, bed_len)
        for s in (-1,1):
            g.box("tarp", s*(W*0.47), deck_y+0.75, bed_cz, 0.06, 1.35, bed_len*0.96)
        g.prism("tarp", [(bed_z1, deck_y+1.42), (bed_z1-0.5, H-0.08), (bed_z0+0.5, H-0.08), (bed_z0, deck_y+1.42)], W*0.94)
        g.cyl("tyre", -W*0.3, deck_y+0.55, bed_z1-0.35, 0.5, 0.3, axis="x", seg=16)  # spare
        for s in (-1,1):
            g.box("dark", s*(W*0.5), deck_y+0.15, bed_cz, 0.03, 0.3, bed_len*0.9)
    elif arch == "pickup":
        g.box("paint", 0, deck_y+0.32, bed_cz, W*0.96, 0.75, bed_len)
        g.box("dark", 0, deck_y+0.62, bed_cz, W*0.8, 0.2, bed_len*0.9)
        if rng.random() < 0.6:
            g.box("cargo", 0, deck_y+0.72, bed_cz, W*0.62, 0.42, bed_len*0.55, taper=0.1)
        for s in (-1,1):  # roll bar
            g.cyl("chrome", s*W*0.4, deck_y+0.62, bed_z1-0.25, 0.04, 0.55, axis="y", seg=8)
        g.cyl("chrome", 0, deck_y+0.9, bed_z1-0.25, 0.04, W*0.8, axis="x", seg=8)
    elif arch == "logging":
        g.box("metal", 0, deck_y, bed_cz, W*0.9, 0.16, bed_len)
        for zz in (bed_z1-0.3, bed_cz, bed_z0+0.3):
            for s in (-1,1):
                g.box("metal", s*(W*0.46), deck_y+0.85, zz, 0.09, 1.7, 0.09)
        rows = [(0, deck_y+0.42), (-W*0.24, deck_y+0.42), (W*0.24, deck_y+0.42),
                (-W*0.12, deck_y+1.05), (W*0.12, deck_y+1.05), (0, deck_y+1.62)]
        for lx, ly in rows[:rng.randint(4,6)]:
            g.cyl("wood", lx, ly, bed_cz, 0.3, bed_len*0.96, axis="z", seg=12)
            g.cyl("cargo", lx, ly, bed_z0+0.03, 0.29, 0.05, axis="z", seg=12)
    lights(g, W, frame_y+0.62, zf+0.1, -L/2-0.03)

def bus_body(g, arch, L, W, H, axles, rng):
    frame_y = axles[-1]["wheelRadiusM"] + 0.38
    chassis(g, L, W, frame_y, axles, tank=False)
    zf, zr = L/2, -L/2
    floor = frame_y + 0.25
    double = arch == "double-decker"
    open_top = arch == "open-top-tour"
    body_top = H if not open_top else floor + (H-floor)*0.62
    # main shell with sloped nose
    nose = 0.55 if arch not in ("city-bus","electric-city","school-bus") else 0.18
    prof = [(zf, floor), (zf, body_top-0.95), (zf-nose, body_top), (zr+0.25, body_top),
            (zr, body_top-0.3), (zr, floor)]
    g.prism("paint", prof, W)
    # skirt + stripe
    for s in (-1,1):
        g.box("accent", s*(W/2+0.01), floor+0.42, 0, 0.025, 0.55, L*0.94)
        g.box("dark", s*(W/2+0.01), floor+0.08, 0, 0.025, 0.22, L*0.94)
    # window bands
    bands = [(floor+1.05, body_top-0.35)]
    if double:
        bands = [(floor+0.95, floor+1.95), (floor+2.35, body_top-0.3)]
    for y0, y1 in bands:
        for s in (-1,1):
            g.box("glass", s*(W/2+0.015), (y0+y1)/2, -0.15, 0.03, y1-y0, L*0.86)
            n = max(4, int(L/1.15))
            for i in range(n+1):  # pillars
                g.box("paint", s*(W/2+0.02), (y0+y1)/2, -L*0.43 + i*(L*0.86/n), 0.035, y1-y0, 0.09)
    # windshield (two-pane for coach, flat for city)
    g.prism("glass", [(zf+0.02, body_top-0.98), (zf-nose+0.03, body_top-0.05),
                      (zf-nose-0.14, body_top-0.05), (zf-0.16, body_top-0.98)], W*0.9)
    if double:
        g.box("glass", 0, floor+2.75, zf-0.12, W*0.88, 0.85, 0.05)
    g.box("dark", 0, body_top-0.22, zf-nose*0.55, W*0.62, 0.3, 0.06)  # destination board
    g.box("light_amber", 0, body_top-0.22, zf-nose*0.55+0.04, W*0.5, 0.18, 0.02)
    # entry door (right side, ahead of front axle)
    door_z = zf - 1.05
    g.box("glass", W/2+0.02, floor+0.95, door_z, 0.035, 1.9, 0.95)
    g.box("dark", W/2+0.03, floor+0.95, door_z, 0.02, 1.9, 0.05)
    if arch in ("city-bus","electric-city","articulated"):
        g.box("glass", W/2+0.02, floor+0.95, -L*0.18, 0.035, 1.9, 1.15)  # rear door
    # roof equipment
    if not open_top:
        g.box("white", 0, body_top+0.09, -L*0.05, W*0.62, 0.18, L*0.42, taper=0.25)  # AC pod
    if arch == "electric-city":
        g.box("accent", 0, body_top+0.16, L*0.22, W*0.7, 0.3, L*0.3, taper=0.2)  # battery hump
        g.box("dark", 0, floor+0.5, zf+0.02, W*0.8, 0.6, 0.05)  # closed grille
    if arch == "alpine-coach":
        for s in (-1,1):  # luggage bay doors
            for i in range(3):
                g.box("metal", s*(W/2+0.012), floor+0.42, -L*0.28+i*L*0.24, 0.02, 0.62, L*0.2)
        g.box("dark", 0, body_top+0.22, -L*0.32, W*0.8, 0.1, 1.6)  # roof rack
        g.box("cargo", -W*0.18, body_top+0.48, -L*0.32, W*0.4, 0.42, 1.2, taper=0.1)
        g.box("tarp", W*0.2, body_top+0.44, -L*0.32, W*0.36, 0.36, 1.0, taper=0.15)
    if arch == "sleeper-coach":
        for s in (-1,1):
            for i in range(5):  # berth windows
                g.box("glass", s*(W/2+0.02), floor+1.85, L*0.3-i*L*0.15, 0.03, 0.5, 0.8)
    if arch == "school-bus":
        g.box("dark", 0, floor+0.55, zf+0.03, W*0.66, 0.5, 0.06)
        for s in (-1,1):
            g.box("light_amber", s*W*0.3, body_top-0.18, zf-0.1, 0.18, 0.14, 0.05)
            g.box("light_tail", s*W*0.12, body_top-0.18, zf-0.1, 0.18, 0.14, 0.05)
        g.box("accent", -W/2-0.14, floor+1.2, L*0.12, 0.04, 0.55, 0.55)  # stop sign panel
    if arch == "articulated":
        g.box("dark", 0, (floor+body_top)/2, -L*0.02, W*0.94, body_top-floor-0.15, 0.85)  # bellows
        for i in range(4):
            g.box("metal", 0, (floor+body_top)/2, -L*0.02-0.32+i*0.21, W*0.96, body_top-floor-0.1, 0.05)
    if open_top:
        for i in range(5):  # upper seats
            for s in (-1,1):
                g.box("seat", s*W*0.24, body_top+0.32, L*0.28-i*L*0.15, W*0.36, 0.55, 0.5)
        g.box("glass", 0, body_top+0.45, zf-0.75, W*0.88, 0.7, 0.04)  # upper windscreen
        for s in (-1,1):
            g.cyl("chrome", s*(W/2-0.05), body_top+0.55, -0.1, 0.03, L*0.85, axis="z", seg=8)
    if arch == "minibus":
        g.box("accent", 0, body_top+0.07, 0, W*0.8, 0.14, L*0.6, taper=0.3)
    if arch == "staff-shuttle":
        for s in (-1,1):
            g.box("white", s*(W/2+0.02), floor+0.95, -L*0.1, 0.025, 0.5, L*0.5)  # livery panel
    # rear panel + engine grille
    g.box("dark", 0, floor+0.75, zr-0.02, W*0.7, 0.85, 0.05)
    g.box("glass", 0, body_top-0.55, zr-0.02, W*0.72, 0.6, 0.04)
    mirrors(g, W, body_top-0.55, zf-0.35)
    lights(g, W, floor+0.45, zf+0.06, zr-0.04, spread=0.38)

def tractor_body(g, arch, L, W, H, axles, rng):
    zf, zr = L/2, -L/2
    rear_r, front_r = axles[1]["wheelRadiusM"], axles[0]["wheelRadiusM"]
    frame_y = rear_r + 0.18
    # chassis spine
    g.box("dark", 0, frame_y, 0, W*0.34, 0.3, L*0.8)
    for ax in axles:
        g.cyl("metal", 0, ax["wheelRadiusM"], ax["zOffsetM"], 0.1, ax["trackWidthM"], axis="x", seg=10)
    g.box("dark", 0, rear_r, axles[1]["zOffsetM"], W*0.42, 0.55, 0.6, taper=0.25)  # rear housing
    vintage = arch == "vintage"
    narrow = arch in ("orchard-narrow","vineyard")
    hood_top = frame_y + (H-frame_y)*0.52
    hood_z1, hood_z0 = zf-0.08, axles[1]["zOffsetM"]+0.55
    # hood with sloped nose
    g.prism("paint", [(hood_z1, frame_y-0.05), (hood_z1, hood_top-0.22),
                      (hood_z1-0.4, hood_top), (hood_z0, hood_top), (hood_z0, frame_y-0.05)], W*0.52)
    g.box("dark", 0, (frame_y+hood_top)/2, hood_z1+0.02, W*0.44, hood_top-frame_y-0.25, 0.06)  # grille
    for i in range(4):
        g.box("chrome", 0, frame_y+0.18+i*(hood_top-frame_y-0.4)/3, hood_z1+0.06, W*0.4, 0.045, 0.02)
    for s in (-1,1):
        g.box("accent", s*(W*0.27), hood_top-0.28, (hood_z0+hood_z1)/2, 0.02, 0.22, hood_z1-hood_z0-0.3)
        # front fenders (only bigger-wheel types)
        if front_r > rear_r*0.62:
            g.box("paint", s*axles[0]["trackWidthM"]/2, front_r*2+0.1, axles[0]["zOffsetM"],
                  axles[0]["wheelWidthM"]*1.5, 0.09, front_r*1.9, taper=0.25)
        # rear fenders
        if not vintage:
            g.box("paint", s*axles[1]["trackWidthM"]/2, rear_r*2+0.12, axles[1]["zOffsetM"]+0.1,
                  axles[1]["wheelWidthM"]*1.6, 0.1, rear_r*2.0, taper=0.3)
    # exhaust stack + air intake
    g.cyl("dark", W*0.2, hood_top+0.32, hood_z0+0.35, 0.055, 0.95, axis="y", seg=10)
    g.cyl("metal", -W*0.2, hood_top+0.18, hood_z0+0.5, 0.09, 0.5, axis="y", seg=10)
    cab_z1, cab_z0 = hood_z0-0.05, zr+0.35
    cab_w = W*(0.62 if narrow else 0.78)
    if arch in ("cabbed-heavy","construction","front-loader","utility","row-crop","equal-wheel-4wd") and not vintage:
        prof = [(cab_z1, frame_y+0.25), (cab_z1, H-0.55), (cab_z1-0.3, H), (cab_z0, H), (cab_z0, frame_y+0.25)]
        g.prism("paint", prof, cab_w)
        g.prism("glass", [(cab_z1+0.015, H-0.58), (cab_z1-0.28, H-0.04),
                          (cab_z1-0.4, H-0.04), (cab_z1-0.12, H-0.58)], cab_w*0.9)
        for s in (-1,1):
            g.box("glass", s*(cab_w/2+0.012), H-0.62, (cab_z0+cab_z1)/2, 0.025, 0.95, cab_z1-cab_z0-0.35)
            g.box("dark", s*(cab_w/2+0.14), frame_y-0.05, cab_z1-0.4, 0.3, 0.06, 0.55)  # step
        g.box("glass", 0, H-0.62, cab_z0-0.015, cab_w*0.85, 0.95, 0.03)
        g.box("accent", 0, H+0.05, (cab_z0+cab_z1)/2, cab_w*1.02, 0.1, cab_z1-cab_z0+0.15)  # roof
        for i in range(2):
            g.box("light_head", (i-0.5)*cab_w*0.5, H-0.12, cab_z1-0.18, 0.16, 0.12, 0.05)
        mirrors(g, cab_w, H-0.5, cab_z1-0.2)
    else:
        # open station: seat, steering, ROPS frame (not vintage)
        g.box("dark", 0, frame_y+0.42, cab_z0+0.55, cab_w*0.8, 0.12, 0.7)  # platform
        g.box("seat", 0, frame_y+0.78, cab_z0+0.45, 0.55, 0.16, 0.55)
        g.box("seat", 0, frame_y+1.08, cab_z0+0.2, 0.55, 0.6, 0.14)
        g.cyl("metal", 0, frame_y+0.85, cab_z1-0.35, 0.04, 0.75, axis="y", seg=8)
        g.cyl("dark", 0, frame_y+1.22, cab_z1-0.42, 0.24, 0.05, axis="z", seg=16)  # wheel
        if not vintage:
            for s in (-1,1):
                g.cyl("paint", s*cab_w*0.46, (frame_y+H)/2+0.2, cab_z0+0.3, 0.05, H-frame_y-0.2, axis="y", seg=8)
            g.cyl("paint", 0, H-0.05, cab_z0+0.3, 0.05, cab_w*0.92, axis="x", seg=8)
            if arch in ("orchard-narrow","vineyard","compact"):
                g.box("tarp", 0, H+0.02, (cab_z0+cab_z1)/2, cab_w*1.05, 0.06, cab_z1-cab_z0+0.2)  # canopy
    # fuel tank + weights + hitch
    g.cyl("paint", 0, hood_top-0.05, hood_z0+0.15, 0.24, W*0.44, axis="x", seg=14)
    g.box("dark", 0, frame_y-0.05, zf-0.18, W*0.5, 0.5, 0.28)  # front weights
    g.box("metal", 0, frame_y-0.25, zr+0.1, 0.16, 0.12, 0.55)  # drawbar
    if arch == "front-loader":
        for s in (-1,1):
            for i in range(5):  # loader arms sloping forward-down
                t = i/5
                g.box("accent", s*W*0.4, frame_y+0.9-t*0.55, hood_z0+0.2+t*(L*0.34),
                      0.12, 0.3, L*0.1)
            g.cyl("chrome", s*W*0.4, frame_y+0.45, hood_z0+0.55, 0.05, 0.8, axis="z", seg=8)
        g.prism("dark", [(zf+0.75, 0.12), (zf+0.75, 0.62), (zf+0.18, 0.62), (zf+0.3, 0.12)], W*0.98)  # bucket
    if arch == "construction":
        for s in (-1,1):
            for i in range(4):  # backhoe boom rear
                t = i/4
                g.box("accent", s*W*0.22, frame_y+0.6+t*0.85, zr-0.15-t*0.75, 0.11, 0.26, 0.5)
        g.prism("dark", [(zr-1.15, 0.1), (zr-1.15, 0.55), (zr-0.62, 0.55), (zr-0.72, 0.1)], W*0.5)
        g.box("paint", 0, frame_y+0.35, zf-0.1, W*0.85, 0.55, 0.16)  # front blade
    if arch == "row-crop":
        g.cyl("metal", 0, frame_y+0.15, zr+0.45, 0.07, W*1.15, axis="x", seg=8)  # toolbar
        for i in range(5):
            g.box("dark", (i-2)*W*0.26, frame_y-0.18, zr+0.45, 0.06, 0.5, 0.2)
    lights(g, W, hood_top-0.18, zf+0.02, zr-0.02, spread=0.3)

# ---------------------------------------------------------------- catalog data
BRANDS = {
    "truck": ["Himalaya Heavy Motors","Garuda Motors","Trishul Trucks","Kailash Commercial","Deodar Motors"],
    "bus": ["Kailash Coachworks","Himalaya Heavy Motors","Nanda Coaches","Pahari Bus Works","Trishul Coaches"],
    "tractor": ["Deodar Tractors","Trishul Agro","Kailash Agro Motors","Garuda Farmworks","Nanda Tractors"],
}
NAME_WORDS = ["Sherpa","Yeti","Kailash","Trishul","Garuda","Nanda","Deodar","Pahari","Himgiri",
              "Kedar","Badrinath","Chopta","Auli","Munsiyari","Kaza","Spiti","Lahaul","Zanskar",
              "Kumaon","Garhwal","Dhaulagiri","Annapurna","Makalu","Cho Oyu","Manaslu","Langtang",
              "Mustang","Dolpo","Humla","Jumla","Rara","Tilicho","Phoksundo","Gosaikunda",
              "Helambu","Rolwaling","Khumbu","Makalu","Kanchen","Sagarmatha","Dhauladhar",
              "Pir Panjal","Zaskar","Karakoram","Hindukush","Pamirs","Tian Shan","Altai","Sayan","Ural"]
COLORS = ["#b45309","#991b1b","#1d4ed8","#065f46","#854d0e","#7c2d12","#155e75","#3f6212",
          "#9d174d","#374151","#c2410c","#0f766e","#a16207","#6d28d9","#be123c","#166534",
          "#1e40af","#92400e","#581c87","#134e4a"]
ACCENTS = ["#111827","#f3f4f6","#f59e0b","#7f1d1d","#0f172a","#e5e7eb","#78350f","#052e16"]

def axle(z, track, r, w, steer, driven, dual=False):
    return {"zOffsetM":round(z,3), "trackWidthM":round(track,3), "wheelRadiusM":round(r,3),
            "wheelWidthM":round(w,3), "steerable":steer, "driven":driven, "dualTires":dual}

def make_specs(cat, arch, variant, rng):
    if cat == "truck":
        base = {"pickup":(5.4,2.0,1.95,150),"army-6x6":(7.6,2.5,3.2,260),"crane":(9.2,2.55,3.6,340),
                "cement-mixer":(8.8,2.55,3.7,360),"tanker":(9.4,2.55,3.5,380),"logging":(9.0,2.55,3.6,420)}
        L,W,H,hp = base.get(arch,(rng.uniform(7.8,9.6),2.5,rng.uniform(3.1,3.8),rng.randint(240,430)))
        L*=rng.uniform(0.94,1.07); W*=rng.uniform(0.97,1.02); H*=rng.uniform(0.95,1.05)
        hp=int(hp*rng.uniform(0.9,1.15))
        six = arch in ("army-6x6","crane","cement-mixer","logging") or (arch not in ("pickup",) and rng.random()<0.45)
        r = 0.52 if arch=="pickup" else rng.uniform(0.5,0.58)
        if six:
            axles=[axle(L*0.32,W-0.55,r,0.36,True,arch=="army-6x6"),
                   axle(-L*0.16,W-0.55,r,0.36,False,True,True),
                   axle(-L*0.34,W-0.55,r,0.36,False,True,True)]
        else:
            axles=[axle(L*0.33,W-0.55,r,0.34,True,False),
                   axle(-L*0.3,W-0.55,r,0.36,False,True,arch!="pickup")]
        payload = 900 if arch=="pickup" else rng.randint(6000,18000)
        return L,W,H,hp,axles,payload,0, rng.randint(68,105), f"{payload/1000:.1f} t payload"
    if cat == "bus":
        base = {"double-decker":(11.0,2.55,4.35,320,78),"minibus":(6.4,2.1,2.75,150,18),
                "articulated":(13.5,2.55,3.2,360,95),"school-bus":(10.2,2.5,3.1,240,52),
                "open-top-tour":(10.6,2.55,3.9,300,64),"sleeper-coach":(12.0,2.55,3.7,400,36)}
        L,W,H,hp,pax = base.get(arch,(rng.uniform(9.8,12.2),2.55,rng.uniform(3.1,3.7),rng.randint(260,420),rng.randint(38,56)))
        L*=rng.uniform(0.95,1.06); H*=rng.uniform(0.96,1.04); hp=int(hp*rng.uniform(0.9,1.12))
        r = rng.uniform(0.46,0.54)
        three = arch in ("articulated","sleeper-coach") or rng.random()<0.3
        if three:
            axles=[axle(L*0.36,W-0.55,r,0.34,True,False),axle(-L*0.2,W-0.55,r,0.36,False,True,True),
                   axle(-L*0.38,W-0.55,r,0.34,False,False)]
        else:
            axles=[axle(L*0.36,W-0.55,r,0.34,True,False),axle(-L*0.3,W-0.55,r,0.36,False,True,True)]
        return L,W,H,hp,axles,1200,pax,rng.randint(72,100),f"{pax} passengers"
    base = {"compact":(3.1,1.5,2.2,38),"cabbed-heavy":(5.2,2.5,3.1,210),"vintage":(3.6,1.8,2.3,52),
            "orchard-narrow":(3.8,1.45,2.4,68),"vineyard":(3.6,1.35,2.25,58),
            "equal-wheel-4wd":(4.6,2.3,2.9,160),"construction":(5.4,2.4,3.0,120)}
    L,W,H,hp = base.get(arch,(rng.uniform(3.9,4.9),rng.uniform(1.9,2.35),rng.uniform(2.5,2.95),rng.randint(70,150)))
    L*=rng.uniform(0.95,1.06); W*=rng.uniform(0.96,1.04); H*=rng.uniform(0.96,1.04)
    hp=int(hp*rng.uniform(0.9,1.15))
    rear_r = rng.uniform(0.62,0.82) if hp>100 else rng.uniform(0.52,0.68)
    front_r = rear_r if arch=="equal-wheel-4wd" else rear_r*rng.uniform(0.55,0.72)
    axles=[axle(L*0.34,W-0.5,front_r,0.3,True,arch in ("equal-wheel-4wd","cabbed-heavy","front-loader")),
           axle(-L*0.3,W-0.55,rear_r,0.42,False,True)]
    payload = rng.randint(1200,4500)
    return L,W,H,hp,axles,payload,1,rng.randint(28,48),f"{payload} kg lift / tow class"

PLURAL = {"truck":"trucks","bus":"buses","tractor":"tractors"}
BUILDERS = {"truck":truck_body, "bus":bus_body, "tractor":tractor_body}
ARCH = {"truck":TRUCK_ARCH, "bus":BUS_ARCH, "tractor":TRACTOR_ARCH}
ARCH_LABEL = {a:a.replace("-"," ").title() for v in ARCH.values() for a in v}

def generate():
    catalog = []
    used_names = set()
    total_bytes = 0
    for cat in ("truck","bus","tractor"):
        os.makedirs(os.path.join(OUT, PLURAL[cat]), exist_ok=True)
        idx = 0
        for arch_i, arch in enumerate(ARCH[cat]):
            for variant in range(5):
                idx += 1
                rng = random.Random(hashlib.sha256(f"{cat}-{arch}-{variant}".encode()).hexdigest())
                L,W,H,hp,axles,payload,pax,top,cap = make_specs(cat, arch, variant, rng)
                primary = COLORS[(idx*7+arch_i*3) % len(COLORS)]
                accent = ACCENTS[(idx*5+variant) % len(ACCENTS)]
                if accent == primary: accent = "#111827"
                brand = BRANDS[cat][(idx+variant) % len(BRANDS[cat])]
                word = NAME_WORDS[(idx*3+arch_i) % len(NAME_WORDS)]
                model_no = 200 + idx*17 + variant*3
                name = f"{word} {model_no} {ARCH_LABEL[arch]}"
                assert name not in used_names, name
                used_names.add(name)
                vid = f"fleet-{cat}-{idx:02d}-{arch}"
                fname = f"{cat}-{idx:02d}-{arch}.glb"
                mats = palette(primary, accent)
                body = Geo()
                BUILDERS[cat](body, arch, L, W, H, axles, rng)
                nodes = [("body", body, (0,0,0))]
                for ai, ax in enumerate(axles):
                    for side, s in (("L",-1),("R",1)):
                        wg = wheel_geo(ax["wheelRadiusM"], ax["wheelWidthM"], ax["dualTires"])
                        nodes.append((f"wheel_a{ai}_{side}", wg,
                                      (s*ax["trackWidthM"]/2, ax["wheelRadiusM"], ax["zOffsetM"])))
                size = write_glb(os.path.join(OUT, PLURAL[cat], fname), nodes, mats)
                total_bytes += size
                torque = int(hp * rng.uniform(4.2, 5.6))
                weight = int((3200 if cat=="truck" else 9500 if cat=="bus" else 2600)
                             * (L/8 if cat!="tractor" else L/4.2) * rng.uniform(0.9,1.15))
                catalog.append({
                    "id":vid, "category":cat, "archetype":arch, "name":name, "brand":brand,
                    "modelPath":f"models/{PLURAL[cat]}/{fname}",
                    "lengthM":round(L,2), "widthM":round(W,2), "heightM":round(H,2),
                    "wheelbaseM":round(axles[0]["zOffsetM"]-axles[-1]["zOffsetM"],2),
                    "powerHp":hp, "torqueNm":torque, "topSpeedKmh":top,
                    "curbWeightKg":weight, "maxPayloadKg":payload, "passengerCapacity":pax,
                    "capacityLabel":cap, "primaryColor":primary, "accentColor":accent,
                    "description":f"{brand} {name}: original {ARCH_LABEL[arch].lower()} built for Himalayan "
                                  f"single-lane passes. {hp} hp, {cap.lower()}, variant {variant+1} of the {arch} line.",
                    "priceCredits": int((hp*900 + payload*6 + pax*4500) * rng.uniform(0.9,1.2)),
                    "axles":axles,
                })
    with open(os.path.join(OUT, "catalog.json"), "w") as f:
        json.dump({"schemaVersion":1,"count":len(catalog),"vehicles":catalog}, f, indent=1)
    ts = ["// GENERATED by tools/fleet/generate_fleet.py — do not edit by hand.",
          "export type FleetCategory = 'truck' | 'bus' | 'tractor';",
          "export interface FleetAxle { zOffsetM: number; trackWidthM: number; wheelRadiusM: number;",
          "  wheelWidthM: number; steerable: boolean; driven: boolean; dualTires: boolean }",
          "export interface FleetVehicle { id: string; category: FleetCategory; archetype: string;",
          "  name: string; brand: string; modelPath: string; lengthM: number; widthM: number;",
          "  heightM: number; wheelbaseM: number; powerHp: number; torqueNm: number;",
          "  topSpeedKmh: number; curbWeightKg: number; maxPayloadKg: number;",
          "  passengerCapacity: number; capacityLabel: string; primaryColor: string;",
          "  accentColor: string; description: string; priceCredits: number; axles: FleetAxle[] }",
          "export const FLEET_CATALOG: FleetVehicle[] = " +
          json.dumps(catalog, indent=1) + ";"]
    os.makedirs(os.path.join(ROOT, "src", "fleet"), exist_ok=True)
    with open(os.path.join(ROOT, "src", "fleet", "catalog.ts"), "w") as f:
        f.write("\n".join(ts) + "\n")
    print(f"Generated {len(catalog)} GLBs, total {total_bytes/1e6:.2f} MB")
    for cat in ("truck","bus","tractor"):
        n = sum(1 for c in catalog if c["category"]==cat)
        print(f"  {cat}: {n}")

if __name__ == "__main__":
    generate()
