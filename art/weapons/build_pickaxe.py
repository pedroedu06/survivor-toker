# Pickaxe (Dec 2026, user reference: plain wooden handle, black curved head with two points).
# Same rules as the other melee weapons (agents/MODELS.md): origin at the grip (right hand), head
# toward -Y, flat sides on +-Z, striking point toward +X. Exports pickaxe.glb and the previews.
#
#   D:/apps/Blender/blender.exe -b art/weapons/weapons.blend --python art/weapons/build_pickaxe.py
#
# weapons.blend is only read (palette, camera, lights); it is never saved.
import bpy, bmesh, math, os
from mathutils import Vector

D = os.path.dirname(os.path.abspath(__file__))
PV = os.path.join(D, "previews")
NAME = "pickaxe"
WOOD, GRAIN, IRON, WORN = "Gun_Wood", "Gun_WoodDark", "Gun_Metal", "Gun_MetalLight"

C = bpy.data.collections.new(NAME)
bpy.context.scene.collection.children.link(C)
bm = bmesh.new()
mats = [WOOD, GRAIN, IRON, WORN]
MI = {m: i for i, m in enumerate(mats)}


def loft(rings, mat, smooth=True, cap0=True, cap1=True):
    """Skins closed rings of points; `mat` is a name or f(ring, side)."""
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(vs[0])
    fs = []
    for i, (a, b) in enumerate(zip(vs, vs[1:])):
        for k in range(n):
            f = bm.faces.new([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]])
            f.material_index = MI[mat(i, k) if callable(mat) else mat]
            f.smooth = smooth
            fs.append(f)
    for cap, ring, i in ((cap0, vs[0], 0), (cap1, vs[-1], len(vs) - 2)):
        if cap:
            f = bm.faces.new(ring)
            f.material_index = MI[mat(i, 0) if callable(mat) else mat]
            fs.append(f)
    bmesh.ops.recalc_face_normals(bm, faces=fs)


# ---- handle: oval wood, flared knob at the bottom, a little wider where it enters the head
HEAD_Y = -0.405
SEG = 20
prof = [(0.064, 0.0090), (0.061, 0.0126), (0.050, 0.0136), (0.034, 0.0120), (0.010, 0.0108), (-0.10, 0.0106),
        (-0.22, 0.0108), (-0.32, 0.0116), (-0.375, 0.0130), (-0.432, 0.0140), (-0.437, 0.0118)]
GRAINS = (2, 8, 13, 17)                                   # thin darker strips along the wood
loft([[(r * math.cos(2 * math.pi * k / SEG), y, 0.86 * r * math.sin(2 * math.pi * k / SEG)) for k in range(SEG)] for y, r in prof],
     lambda i, k: GRAIN if k in GRAINS and 2 <= i <= 7 else WOOD)

# ---- head: one curved iron bar, thick at the eye, tapering to a point on each side. The points
# drop back toward the handle, as in the reference. Octagonal section = bevelled edges.
SPAN, DROP, N = 0.132, 0.032, 14


def station(t):
    """t in -1..1 along the head."""
    a = abs(t)
    x = SPAN * t
    y = HEAD_Y + DROP * a ** 1.8
    h = 0.0165 * (1 - a ** 1.35) + 0.0016                  # half height (along the handle)
    z = 0.0118 * (1 - a ** 1.6) + 0.0014                   # half thickness
    return x, y, h, z


rings = []
for i in range(2 * N + 1):
    t = (i - N) / N
    x, y, h, z = station(t)
    x2, y2, *_ = station(min(1, t + 0.02)); x1, y1, *_ = station(max(-1, t - 0.02))
    d = Vector((x2 - x1, y2 - y1, 0)).normalized()
    up = Vector((-d.y, d.x, 0))                            # across the bar, in the head's plane
    b = 0.55
    rings.append([Vector((x, y, 0)) + up * (h * u) + Vector((0, 0, z * w))
                  for u, w in ((1, b), (b, 1), (-b, 1), (-1, b), (-1, -b), (-b, -1), (b, -1), (1, -b))])
loft(rings, lambda i, k: WORN if i < 4 or i >= 2 * N - 4 else IRON, smooth=False)

# ---- eye: the bevelled iron socket the handle goes through
EY = [(HEAD_Y + 0.029, 0.0165, 0.0155), (HEAD_Y + 0.025, 0.0190, 0.0180), (HEAD_Y - 0.019, 0.0200, 0.0180), (HEAD_Y - 0.023, 0.0175, 0.0155)]
b = 0.6
loft([[(rx * u, y, rz * w) for u, w in ((1, b), (b, 1), (-b, 1), (-1, b), (-1, -b), (-b, -1), (b, -1), (1, -b))] for y, rx, rz in EY],
     IRON, smooth=False)

me = bpy.data.meshes.new(NAME)
bm.to_mesh(me)
bm.free()
for m in mats:
    me.materials.append(bpy.data.materials[m])
obj = bpy.data.objects.new(NAME, me)
C.objects.link(obj)
for nm, loc in ((NAME + "_head", (SPAN, HEAD_Y + DROP, 0)), (NAME + "_blade_base", (0.02, HEAD_Y, 0))):
    e = bpy.data.objects.new(nm, None)
    e.empty_display_size = 0.01
    e.location = loc
    e.parent = obj
    C.objects.link(e)

# ---- export (same settings as the other weapons)
sc = bpy.context.scene
vl = bpy.context.view_layer
vl.update()
for x in vl.objects:
    x.select_set(False)
for x in C.objects:
    x.select_set(True)
vl.objects.active = obj
bpy.ops.export_scene.gltf(filepath=os.path.join(D, NAME + ".glb"), use_selection=True, export_yup=True, export_apply=True,
                          export_extras=True, export_animations=False, export_cameras=False, export_lights=False)

# ---- previews: flat side (icon source, head to the left) + 3/4
for c in bpy.data.collections:
    c.hide_render = c.name != NAME
pts = [Vector(v) for v in obj.bound_box]
lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
ctr, size = (lo + hi) / 2, hi - lo
cam = bpy.data.objects["GunCam"]; sc.camera = cam; cd = cam.data
cd.type = 'ORTHO'; cd.ortho_scale = size.y * 1.25
sc.render.resolution_x = 900; sc.render.resolution_y = 520
cam.location = ctr + Vector((0, 0, 1)); cam.rotation_euler = (0, 0, math.pi / 2)
sc.render.filepath = os.path.join(PV, NAME + ".png"); bpy.ops.render.render(write_still=True)
cd.type = 'PERSP'; cd.lens = 50
cam.location = ctr + Vector((0.55, -0.35, 0.62)) * size.y * 1.75
cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
sc.render.resolution_x = 1000; sc.render.resolution_y = 600
sc.render.filepath = os.path.join(PV, NAME + "_34.png"); bpy.ops.render.render(write_still=True)
print("PICKAXE tris", sum(len(p.vertices) - 2 for p in me.polygons), "size", [round(v, 3) for v in size])
