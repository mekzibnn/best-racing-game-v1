# Build a serious GT3 race car as original art, in Blender, headless.
# Own art for make.fun best-racing-game-20261202-2000 (entry v1).
# Car faces +Y in Blender (front = +Y), X = width, Z = up. 1 unit = 1 m.
# Proportions: length 4.62, width 2.05, wheelbase 2.55, height ~1.20.
# Long hood, cabin set back, low roof, big swan-neck rear wing, splitter,
# diffuser, flared arches, 18" 5-spoke wheels (front narrower than rear).
import bpy
import math
from mathutils import Vector

# ---------------------------------------------------------------- clean scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1.0

# ---------------------------------------------------------------- materials
def make_mat(name, color, metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return m

MAT_BODY   = make_mat("BodyPaint", (0.78, 0.03, 0.08), metallic=0.65, roughness=0.32)
MAT_GLASS  = make_mat("Glass", (0.02, 0.03, 0.05), metallic=0.9, roughness=0.08)
MAT_CARBON = make_mat("Carbon", (0.03, 0.03, 0.03), metallic=0.25, roughness=0.55)
MAT_TIRE   = make_mat("Tire", (0.02, 0.02, 0.02), metallic=0.0, roughness=0.95)
MAT_RIM    = make_mat("Rim", (0.75, 0.75, 0.78), metallic=1.0, roughness=0.28)
MAT_DISC   = make_mat("BrakeDisc", (0.45, 0.45, 0.48), metallic=0.9, roughness=0.4)
MAT_NUT    = make_mat("CentreLock", (0.85, 0.65, 0.15), metallic=1.0, roughness=0.3)
MAT_WHITE  = make_mat("StripeWhite", (0.92, 0.92, 0.92), metallic=0.3, roughness=0.4)
MAT_LED_F  = make_mat("LedFront", (1.0, 1.0, 1.0), emission=(1.0, 1.0, 0.95), emission_strength=6.0)
MAT_LED_R  = make_mat("LedRear", (0.6, 0.0, 0.0), emission=(1.0, 0.05, 0.05), emission_strength=5.0)
MAT_EXHAUST= make_mat("Exhaust", (0.6, 0.6, 0.62), metallic=1.0, roughness=0.35)

def assign(obj, mat):
    if obj.data and hasattr(obj.data, "materials"):
        obj.data.materials.append(mat)

# ---------------------------------------------------------------- loft helper
def ring_points(half_w, top_z, bot_z):
    """14 points around a rounded car cross-section, in (x, z).
    Heights are fractions of (top_z - bot_z), so the same profile works for
    the tall body and the short glass cabin alike."""
    h = top_z - bot_z
    return [
        (-half_w,        bot_z + 0.10 * h),
        (-half_w * 1.00, bot_z + 0.35 * h),
        (-half_w * 0.97, bot_z + 0.65 * h),
        (-half_w * 0.78, bot_z + 0.92 * h),
        (-half_w * 0.50, bot_z + 0.98 * h),
        (-half_w * 0.20, top_z),
        ( half_w * 0.20, top_z),
        ( half_w * 0.50, bot_z + 0.98 * h),
        ( half_w * 0.78, bot_z + 0.92 * h),
        ( half_w * 0.97, bot_z + 0.65 * h),
        ( half_w * 1.00, bot_z + 0.35 * h),
        ( half_w,        bot_z + 0.10 * h),
        ( half_w * 0.70, bot_z),
        (-half_w * 0.70, bot_z),
    ]

def make_loft(name, stations, bot_z, mat):
    """stations: list of (y, half_w, top_z). Returns the mesh object."""
    n_ring = 14
    verts = []
    for (y, w, top) in stations:
        for (x, z) in ring_points(w, top, bot_z):
            verts.append((x, y, z))
    faces = []
    n_st = len(stations)
    for s in range(n_st - 1):
        for i in range(n_ring):
            j = (i + 1) % n_ring
            a = s * n_ring + i
            b = s * n_ring + j
            c = (s + 1) * n_ring + j
            d = (s + 1) * n_ring + i
            faces.append((a, b, c, d))
    # end caps: triangle fans around the ring centre
    for s, flip in ((0, True), (n_st - 1, False)):
        cx = sum(v[0] for v in verts[s*n_ring:(s+1)*n_ring]) / n_ring
        cy = verts[s*n_ring][1]
        cz = sum(v[2] for v in verts[s*n_ring:(s+1)*n_ring]) / n_ring
        ci = len(verts)
        verts.append((cx, cy, cz))
        for i in range(n_ring):
            j = (i + 1) % n_ring
            a = s * n_ring + i
            b = s * n_ring + j
            faces.append((ci, b, a) if flip else (ci, a, b))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    assign(obj, mat)
    for p in mesh.polygons:
        p.use_smooth = True
    # outward normals
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    obj.select_set(False)
    return obj

# ---------------------------------------------------------------- main body
# (y, half_width, top_z) — rear (-2.31) to nose (+2.31). Long hood, low nose,
# beltline ~0.88, cabin base sits on top of the body.
body = make_loft("Body", [
    (-2.31, 0.92, 0.72),
    (-2.05, 1.00, 0.78),
    (-1.60, 1.025, 0.86),
    (-0.90, 1.025, 0.88),
    (-0.20, 1.00, 0.88),
    ( 0.50, 0.99, 0.84),
    ( 1.10, 0.96, 0.72),
    ( 1.70, 0.90, 0.60),
    ( 2.10, 0.80, 0.52),
    ( 2.31, 0.62, 0.48),
], bot_z=0.06, mat=MAT_BODY)

# ---------------------------------------------------------------- glass cabin
# Set back (mid-engine look): windshield base y=+0.55, roof peak y=-0.80.
cabin = make_loft("Cabin", [
    (-1.45, 0.74, 0.90),
    (-1.25, 0.78, 1.06),
    (-0.80, 0.80, 1.15),
    (-0.20, 0.78, 1.14),
    ( 0.25, 0.72, 1.02),
    ( 0.50, 0.66, 0.90),
], bot_z=0.80, mat=MAT_GLASS)

# ---------------------------------------------------------------- box helper
def box(name, loc, dims, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    assign(o, mat)
    # soften edges a touch with a bevel modifier
    mod = o.modifiers.new("soft", 'BEVEL')
    mod.width = 0.012
    mod.segments = 2
    return o

def cyl(name, loc, radius, depth, mat, rot=(0, 0, 0), verts=28):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth,
                                        location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    assign(o, mat)
    return o

# ---------------------------------------------------------------- aero
# Front splitter: protrudes ahead of the nose, carbon.
box("Splitter", (0, 2.28, 0.09), (1.98, 0.55, 0.035), MAT_CARBON)
# Canards at the front corners.
box("CanardL", (-0.88, 2.12, 0.30), (0.10, 0.34, 0.02), MAT_CARBON, rot=(0.15, 0.0, 0.35))
box("CanardR", ( 0.88, 2.12, 0.30), (0.10, 0.34, 0.02), MAT_CARBON, rot=(-0.15, 0.0, -0.35))
# Front grille / intake, dark.
box("Grille", (0, 2.30, 0.30), (1.20, 0.06, 0.18), MAT_CARBON)
# Headlight LED strips.
box("HeadlightL", (-0.55, 2.24, 0.56), (0.55, 0.05, 0.07), MAT_LED_F, rot=(0.0, 0.0, 0.12))
box("HeadlightR", ( 0.55, 2.24, 0.56), (0.55, 0.05, 0.07), MAT_LED_F, rot=(0.0, 0.0, -0.12))
# Full-width rear LED strip.
box("Taillight", (0, -2.30, 0.68), (1.50, 0.04, 0.06), MAT_LED_R)
# Rear wing: big main plane on swan-neck mounts + upper flap + endplates.
box("WingMain", (0, -2.18, 1.02), (1.78, 0.38, 0.035), MAT_BODY, rot=(-0.14, 0, 0))
box("WingFlap", (0, -2.28, 1.11), (1.70, 0.18, 0.025), MAT_CARBON, rot=(-0.30, 0, 0))
box("SwanNeckL", (-0.35, -2.06, 0.92), (0.04, 0.30, 0.30), MAT_CARBON, rot=(0.10, 0, 0))
box("SwanNeckR", ( 0.35, -2.06, 0.92), (0.04, 0.30, 0.30), MAT_CARBON, rot=(0.10, 0, 0))
box("EndplateL", (-0.89, -2.20, 1.02), (0.02, 0.44, 0.26), MAT_CARBON)
box("EndplateR", ( 0.89, -2.20, 1.02), (0.02, 0.44, 0.26), MAT_CARBON)
# Rear diffuser: angled panel + 4 vertical fins (rear edge higher).
box("Diffuser", (0, -2.24, 0.20), (1.70, 0.45, 0.03), MAT_CARBON, rot=(-0.45, 0, 0))
for i, fx in enumerate((-0.6, -0.2, 0.2, 0.6)):
    box(f"DiffuserFin{i}", (fx, -2.26, 0.16), (0.02, 0.35, 0.22), MAT_CARBON, rot=(-0.45, 0, 0))
# Centre exhaust.
cyl("Exhaust", (0, -2.33, 0.30), 0.05, 0.14, MAT_EXHAUST, rot=(math.pi / 2, 0, 0), verts=16)
# Mirrors on stalks.
for sx in (-1, 1):
    cyl(f"MirrorStalk{'L' if sx < 0 else 'R'}", (sx * 0.95, 0.15, 0.95), 0.015, 0.22,
        MAT_CARBON, rot=(0, math.pi / 2, 0), verts=8)
    box(f"Mirror{'L' if sx < 0 else 'R'}", (sx * 1.06, 0.15, 0.95), (0.10, 0.16, 0.07), MAT_BODY)

# ---------------------------------------------------------------- livery stripe
# White centre stripe over the hood and the rear deck (not over the glass).
# Hood top falls toward the nose, so the stripe tilts nose-down (rot x < 0);
# the deck falls toward the tail, so its stripe tilts tail-down (rot x > 0).
box("StripeHood", (0, 1.30, 0.69), (0.50, 1.50, 0.012), MAT_WHITE, rot=(-0.20, 0, 0))
box("StripeDeck", (0, -1.85, 0.83), (0.50, 0.70, 0.012), MAT_WHITE, rot=(0.12, 0, 0))

# ---------------------------------------------------------------- wheels
# Axles at y = +/-1.275 (wheelbase 2.55). Front tyres 27/65-18 (r 0.335, w 0.27),
# rear 31/71-18 (r 0.355, w 0.31). 5-spoke rims + centre-lock nut.
def make_arch(name, x, y, radius):
    """Flared-arch lip: a tube following only the UPPER half of a circle
    around the wheel (a full ring would show as a red circle below the car)."""
    R = radius + 0.07
    tube = 0.05
    n_arc, n_sec = 18, 8
    verts, faces = [], []
    for i in range(n_arc + 1):
        a = math.pi * i / n_arc  # 0 (front, low) -> pi (rear, low), over the top
        cy = y + math.cos(a) * R
        cz = radius + math.sin(a) * R
        # Tube cross-section: X axis + the radial direction in the Y-Z plane.
        ry, rz = math.cos(a), math.sin(a)
        for j in range(n_sec):
            b = 2 * math.pi * j / n_sec
            verts.append((x + math.cos(b) * tube,
                          cy + math.sin(b) * tube * ry,
                          cz + math.sin(b) * tube * rz))
    for i in range(n_arc):
        for j in range(n_sec):
            k = (j + 1) % n_sec
            a0 = i * n_sec + j
            b0 = i * n_sec + k
            c0 = (i + 1) * n_sec + k
            d0 = (i + 1) * n_sec + j
            faces.append((a0, b0, c0, d0))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    assign(obj, MAT_BODY)
    for p in mesh.polygons:
        p.use_smooth = True
    return obj

def make_wheel(name, x, y, radius, width):
    # Children are built at LOCAL (0,0,0) under their pivots: assigning a
    # parent in Blender does not keep the child's world transform, so an
    # absolute location would be applied twice.
    steer = bpy.data.objects.new(name, None)          # steer pivot (empty)
    bpy.context.collection.objects.link(steer)
    steer.location = (x, y, radius)
    spin = bpy.data.objects.new(name + "_Spin", None)  # spin pivot (empty)
    bpy.context.collection.objects.link(spin)
    spin.location = (0, 0, 0)
    spin.parent = steer
    tire = cyl(name + "_Tire", (0, 0, 0), radius, width, MAT_TIRE,
               rot=(0, math.pi / 2, 0), verts=32)
    tire.parent = spin
    rim = cyl(name + "_Rim", (0, 0, 0), radius * 0.68, width + 0.02, MAT_RIM,
              rot=(0, math.pi / 2, 0), verts=24)
    rim.parent = spin
    disc = cyl(name + "_Disc", (0, 0, 0), radius * 0.55, width * 0.5, MAT_DISC,
               rot=(0, math.pi / 2, 0), verts=20)
    disc.parent = spin
    nut = cyl(name + "_Nut", (0.02 if x > 0 else -0.02, 0, 0), 0.05, width + 0.06,
              MAT_NUT, rot=(0, math.pi / 2, 0), verts=12)
    nut.parent = spin
    for k in range(5):
        ang = k * 2 * math.pi / 5
        # Spoke: long axis is local Z; R_x(-ang) points it along the radial
        # direction (0, sin ang, cos ang).
        bpy.ops.mesh.primitive_cube_add(location=(0, math.sin(ang) * radius * 0.30,
                                                 math.cos(ang) * radius * 0.30))
        sp = bpy.context.active_object
        sp.name = name + f"_Spoke{k}"
        sp.dimensions = (width + 0.04, 0.07, radius * 0.62)
        sp.rotation_euler = (-ang, 0, 0)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        assign(sp, MAT_RIM)
        sp.parent = spin
    make_arch(name + "_Arch", 1.02 if x > 0 else -1.02, y, radius)
    return steer

make_wheel("WheelFL", -0.95,  1.275, 0.335, 0.27)
make_wheel("WheelFR",  0.95,  1.275, 0.335, 0.27)
make_wheel("WheelRL", -0.95, -1.275, 0.355, 0.31)
make_wheel("WheelRR",  0.95, -1.275, 0.355, 0.31)

# ---------------------------------------------------------------- export GLB
import os
out_dir = "/home/hatch/workspace/makefun-racing/best-racing-game-v1/game/assets"
os.makedirs(out_dir, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.join(out_dir, "gt3.glb"),
                          export_format='GLB', export_apply=True)

# ---------------------------------------------------------------- still renders
# NOTE: EEVEE stills are skipped here — libEGL.so.1 is missing in this VM and
# Blender crashes at render time (export above already succeeded). Visual QA
# runs through the three.js showcase instead (tools/car-showcase.html).
print("GT3 CAR DONE")
