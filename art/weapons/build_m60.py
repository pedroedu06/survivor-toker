"""
M60 machine gun (user 2026-12-24, from a photo): builds the model in weapons.blend, keys its clips,
exports m60.glb and renders the previews. Safe to run again (it replaces the collection `m60`).

    D:/apps/Blender/blender.exe -b art/weapons/weapons.blend --python art/weapons/build_m60.py

Real-size coordinates like the other guns (`gun_lib`): barrel toward -Y, up +Z, the belt on +X (the
gun's left side). Same GRIP as the rifles, so the hand poses line up.
"""
import json
import math
import os
import struct

import bpy
from mathutils import Vector

bpy.context.preferences.filepaths.save_version = 0  # no .blend1 backup
HERE = os.path.dirname(os.path.abspath(__file__))
ns = {}
exec(bpy.data.texts["gun_lib"].as_string(), ns)
GB, S, empty = ns["GB"], ns["S"], ns["empty"]
ID = "m60"
M, ML, P, PG, R, BR, CU = (
    "Gun_Metal", "Gun_MetalLight", "Gun_Polymer", "Gun_PolymerGrey", "Gun_Rubber", "Gun_Brass", "Gun_Copper",
)
ns["MATS"][CU] = bpy.data.materials[CU]
GRIP = (0.045, 0, -0.10)
BZ = 0.024  # barrel axis
PITCH = 0.0165  # distance between two rounds of the belt


# ---- start clean -------------------------------------------------------------------------------
old = bpy.data.collections.get(ID)
if old:
    for o in list(old.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.collections.remove(old)
for d in [d for d in bpy.data.armatures if d.name.startswith(ID + "_")]:
    bpy.data.armatures.remove(d, do_unlink=True)
for a in [a for a in bpy.data.actions if a.name.startswith(ID + "_")]:
    bpy.data.actions.remove(a, do_unlink=True)
C = bpy.data.collections.new(ID)
bpy.context.scene.collection.children.link(C)


def ring(b, y, z, r, rr, m, seg=16):
    """A ring facing the shooter (rear sight), as short tubes around the circle."""
    for k in range(seg):
        a0 = 2 * math.pi * k / seg
        a = a0 + math.pi / seg
        length = 2 * r * math.sin(math.pi / seg) * 1.12
        b.box(y - rr, y + rr, z + r * math.sin(a) - length / 2, z + r * math.sin(a) + length / 2, rr * 2, m,
              x=r * math.cos(a), bev=0.0, rot=(0, -a, 0))


def leg(b, side):
    """One bipod leg: from the hinge under the barrel down, out and a little forward, with a foot."""
    top = Vector((side * 0.012, -0.595, 0.004))
    foot = Vector((side * 0.088, -0.640, -0.205))
    d = foot - top
    n = 11
    ang_y = math.atan2(-d.x, -d.z) * -1  # lean out
    ang_x = math.atan2(d.y, -d.z)  # lean forward
    mid = (top + foot) / 2
    L = d.length
    rot = (ang_x * 1.0, -ang_y, 0)
    b.box(mid.y - 0.0045, mid.y + 0.0045, mid.z - L / 2, mid.z + L / 2, 0.010, M, x=mid.x, bev=0.0015, rot=rot)
    c = top + d * 0.56  # the wide pressed-steel plate
    b.box(c.y - 0.013, c.y + 0.013, c.z - L * 0.33, c.z + L * 0.33, 0.006, M, x=c.x, bev=0.0015, rot=rot)
    for i in range(n):  # its row of holes
        q = top + d * (0.27 + 0.058 * i)
        b.cyl(q.x - 0.0042, q.x + 0.0042, 0.0042, R, z=q.z, x=q.y - 0.006, axis='X', seg=6)
    b.box(foot.y - 0.020, foot.y + 0.016, foot.z - 0.006, foot.z + 0.002, 0.034, M, x=foot.x, bev=0.002)


# ---- body --------------------------------------------------------------------------------------
b = GB(GRIP)
# receiver, with the feed tray opening on the left
b.prism([(-0.185, -0.046), (0.150, -0.046), (0.165, -0.036), (0.165, 0.030), (-0.185, 0.030)], 0.050, M, bev=0.003)
b.box(-0.105, 0.060, 0.028, 0.038, 0.056, ML, bev=0.001)  # feed tray
b.box(0.055, 0.088, 0.026, 0.040, 0.046, M, bev=0.001)  # what the cover rests on
b.box(-0.120, -0.100, 0.026, 0.042, 0.044, M, bev=0.001)
b.box(-0.085, 0.005, 0.012, 0.034, 0.010, R, x=0.0225, bev=0.001)  # belt opening
b.box(-0.100, -0.088, 0.004, 0.036, 0.012, M, x=0.027, bev=0.0015)  # belt guides
b.box(0.008, 0.020, 0.004, 0.036, 0.012, M, x=0.027, bev=0.0015)
b.box(-0.060, 0.050, -0.012, 0.010, 0.003, ML, x=-0.0258, bev=0.0008)  # ejection port (right)
b.box(-0.050, 0.150, -0.030, -0.024, 0.0525, R, bev=0.0)  # lower groove
for y, z in ((-0.165, -0.034), (-0.165, 0.016), (-0.120, -0.034), (0.100, -0.036), (0.140, 0.014), (0.140, -0.034), (0.085, 0.014)):
    for sx in (-1, 1):
        b.sph(0.0030, (sx * 0.0252, y, z), ML, 6)
# handguard with ribs along it, and the perforated heat shield on top
b.prism([(-0.425, -0.050), (-0.180, -0.050), (-0.180, 0.014), (-0.418, 0.014), (-0.430, 0.000), (-0.430, -0.040)], 0.054, P, bev=0.006)
for sx in (-1, 1):
    for k in range(5):
        z = -0.040 + k * 0.0105
        b.box(-0.408, -0.200, z - 0.0026, z + 0.0026, 0.004, PG, x=sx * 0.0272, bev=0.001)
for k in range(6):
    b.box(-0.400 + k * 0.036, -0.384 + k * 0.036, -0.053, -0.049, 0.040, PG, bev=0.001)
b.cyl(-0.420, -0.178, 0.0265, M, z=0.020, seg=24)
for a in (-62, -31, 0, 31, 62):
    ra = math.radians(a)
    for k in range(9):
        y = -0.402 + k * 0.0255 + (0.012 if a in (-31, 31) else 0.0)
        if y > -0.19:
            continue
        b.box(y - 0.0062, y + 0.0062, 0.020 + 0.0262 * math.cos(ra) - 0.0010, 0.020 + 0.0262 * math.cos(ra) + 0.0010, 0.0075, R,
              x=0.0262 * math.sin(ra), bev=0.0, rot=(0, ra, 0))
# barrel, gas cylinder under it, clamps
b.cyl(-0.650, -0.170, 0.0115, M, z=BZ, seg=20)
b.cyl(-0.545, -0.410, 0.0145, M, z=-0.018, seg=20)
b.cyl(-0.590, -0.545, 0.0110, ML, z=-0.018, seg=18)
b.cyl(-0.5915, -0.5895, 0.0060, R, z=-0.018, seg=12)
for y in (-0.535, -0.480):
    b.cyl(y - 0.007, y + 0.007, 0.0165, M, z=BZ, seg=18)
    b.box(y - 0.006, y + 0.006, -0.018, BZ, 0.014, M, bev=0.0015)
b.box(-0.515, -0.502, -0.044, -0.030, 0.010, M, bev=0.002)  # gas plug
# flash hider
b.cyl(-0.725, -0.650, 0.0135, M, z=BZ, r2=0.0150, seg=16)
b.cyl(-0.7265, -0.7240, 0.0085, R, z=BZ, seg=14)
for k in range(5):
    a = 2 * math.pi * k / 5
    b.box(-0.712, -0.668, BZ + 0.0148 * math.cos(a) - 0.0012, BZ + 0.0148 * math.cos(a) + 0.0012, 0.0052, R,
          x=0.0148 * math.sin(a), bev=0.0, rot=(0, a, 0))
# front sight: an A-frame with its post
b.box(-0.632, -0.588, BZ - 0.016, BZ + 0.016, 0.034, M, bev=0.003)
b.prism([(-0.626, BZ + 0.012), (-0.594, BZ + 0.012), (-0.606, 0.098), (-0.614, 0.098)], 0.007, M, bev=0.0012)
b.box(-0.6125, -0.6075, 0.096, 0.112, 0.0035, ML, bev=0.0)
# bipod
b.cyl(-0.024, 0.024, 0.0085, M, z=0.002, x=-0.595, axis='X', seg=14)
leg(b, 1)
leg(b, -1)
# carrying handle, folded on the left of the shield
b.box(-0.372, -0.360, 0.010, 0.052, 0.008, M, x=0.031, bev=0.0015)
b.cyl(-0.372, -0.290, 0.0075, R, z=0.014, x=0.038, seg=12)
# rear sight: the round anti-air ring of the photo
b.box(-0.158, -0.126, 0.028, 0.046, 0.030, M, bev=0.002)
b.box(-0.146, -0.138, 0.044, 0.074, 0.010, M, bev=0.001)
ring(b, -0.142, 0.096, 0.0235, 0.0024, M)
b.box(-0.1435, -0.1405, 0.074, 0.118, 0.0026, M, bev=0.0)
b.box(-0.1435, -0.1405, 0.0947, 0.0973, 0.045, M, bev=0.0)
ring(b, -0.142, 0.096, 0.0070, 0.0014, ML, 8)
# trigger group and pistol grip
b.prism([(0.028, -0.046), (0.066, -0.046), (0.094, -0.150), (0.086, -0.162), (0.058, -0.158), (0.026, -0.058)], 0.032, R, bev=0.006)
for sx in (-1, 1):
    for k in range(5):
        b.box(0.046 + k * 0.0065, 0.049 + k * 0.0065, -0.142, -0.076, 0.0016, P, x=sx * 0.0165, bev=0.0, rot=(0.26, 0, 0))
b.prism([(-0.050, -0.044), (-0.044, -0.078), (0.030, -0.080), (0.036, -0.046), (0.028, -0.046), (0.024, -0.072), (-0.036, -0.070), (-0.041, -0.044)], 0.012, M, bev=0.0015)
b.box(-0.004, 0.005, -0.070, -0.044, 0.006, ML, bev=0.0015, rot=(0.25, 0, 0))
# buffer tube and rubber stock
b.prism([(0.160, -0.030), (0.300, -0.018), (0.300, 0.036), (0.160, 0.034)], 0.040, M, bev=0.005)
b.box(0.172, 0.285, 0.034, 0.039, 0.022, ML, bev=0.001)
b.prism([(0.270, 0.042), (0.300, 0.047), (0.408, 0.056), (0.420, 0.048), (0.424, -0.108), (0.410, -0.118), (0.366, -0.104), (0.318, -0.040), (0.270, -0.026)], 0.046, R, bev=0.007)
b.box(0.420, 0.429, -0.106, 0.044, 0.044, P, bev=0.003)
for k in range(9):
    b.box(0.4285, 0.4305, -0.096 + k * 0.0155, -0.090 + k * 0.0155, 0.038, R, bev=0.0)
for sx in (-1, 1):
    b.box(0.330, 0.402, 0.018, 0.026, 0.003, PG, x=sx * 0.0232, bev=0.0008, rot=(-0.05, 0, 0))
b.box(0.376, 0.396, 0.054, 0.062, 0.030, M, bev=0.002)  # shoulder rest
body = b.obj(ID, C)

# ---- feed cover (opens on the reload, hinged at the front) ------------------------------------
cb = GB(GRIP)
cb.prism([(-0.112, 0.037), (0.084, 0.037), (0.092, 0.044), (0.086, 0.060), (0.060, 0.068), (-0.096, 0.068), (-0.112, 0.058)], 0.052, M, bev=0.004)
cb.box(-0.080, 0.050, 0.0675, 0.0715, 0.030, ML, bev=0.0015)
for k in range(5):
    cb.box(-0.070 + k * 0.024, -0.058 + k * 0.024, 0.0705, 0.0730, 0.022, M, bev=0.001)
cb.box(0.074, 0.092, 0.048, 0.060, 0.062, ML, bev=0.002)  # latch
cb.cyl(-0.028, 0.028, 0.0062, ML, z=0.044, x=-0.110, axis='X', seg=12)
cover = cb.obj(ID + "_cover", C, parent=body, pivot=(0, -0.110, 0.044))

# ---- charging handle (right side) --------------------------------------------------------------
hb = GB(GRIP)
hb.box(-0.130, -0.112, -0.004, 0.008, 0.010, M, x=-0.029, bev=0.0015)
hb.cyl(-0.058, -0.032, 0.0062, ML, z=0.002, x=-0.121, axis='X', seg=12)
bolt = hb.obj(ID + "_bolt", C, parent=body, pivot=(-0.029, -0.121, 0.002))

# ---- ammo belt: rounds pointing forward, hanging out of the tray and curling at the end --------
AT = Vector((0.0310, -0.040, 0.024))
bb = GB(GRIP)
p = AT.copy()
heading = math.radians(-20)  # 0 = straight out (+X), -90 = straight down
ROUNDS = 15
joints = [AT.copy()]  # where the belt bends: the center of each round
owner = []  # round of each vertex
for i in range(ROUNDS):
    y = p.y + (0.0 if i < 11 else (i - 10) * 0.004)
    # (cyl: `r` is the rear end, `r2` the front one)
    bb.cyl(y - 0.016, y + 0.030, 0.0064, BR, z=p.z, x=p.x, seg=10)
    bb.cyl(y - 0.024, y - 0.016, 0.0064, BR, z=p.z, x=p.x, r2=0.0042, seg=10)
    bb.cyl(y - 0.034, y - 0.024, 0.0042, CU, z=p.z, x=p.x, r2=0.0034, seg=8, cap=False)
    bb.cyl(y - 0.045, y - 0.034, 0.0034, CU, z=p.z, x=p.x, r2=0.0006, seg=8, cap=False)
    bb.cyl(y - 0.006, y + 0.012, 0.0073, M, z=p.z, x=p.x, seg=8)  # link
    step = Vector((math.cos(heading) * PITCH, 0, math.sin(heading) * PITCH))
    q = p + step
    bb.box(y - 0.004, y + 0.010, (p.z + q.z) / 2 - 0.0022, (p.z + q.z) / 2 + 0.0022, PITCH, M, x=(p.x + q.x) / 2, bev=0.0,
           rot=(0, -heading, 0))
    p = q
    joints.append(q.copy())
    owner += [i] * (len(bb.bm.verts) - len(owner))
    if i < 4:
        heading = max(math.radians(-92), heading - math.radians(24))
    elif i >= 11:
        heading += math.radians(20)
links = bb.obj(ID + "_belt_mesh", C, parent=body, pivot=tuple(AT))

# Its bones (user 2026-12-24, for lobby animations): a chain with one bone per round, `belt_01` at the
# tray to `belt_15` at the free end. Each round follows only its bone, so the belt bends at the links
# and no bullet is deformed. The armature object is `m60_belt`: the clips below move it whole.
rig = bpy.data.armatures.new(ID + "_belt")
rig.display_type = 'STICK'
belt = bpy.data.objects.new(ID + "_belt", rig)
belt.show_in_front = True
C.objects.link(belt)
belt.parent = body
belt.location = links.location
vl = bpy.context.view_layer
vl.objects.active = belt
bpy.ops.object.mode_set(mode='EDIT')
for i in range(ROUNDS):
    e = rig.edit_bones.new(f"belt_{i + 1:02d}")
    e.head = (joints[i] - AT) * S
    e.tail = (joints[i + 1] - AT) * S
    e.align_roll(Vector((0, -1, 0)))  # local Z along the bullets: turning on Z curls the belt
    if i:
        e.parent = rig.edit_bones[f"belt_{i:02d}"]
        e.use_connect = True
bpy.ops.object.mode_set(mode='OBJECT')
for b_ in belt.pose.bones:
    b_.rotation_mode = 'XYZ'
links.parent = belt
links.location = (0, 0, 0)
assert len(owner) == len(links.data.vertices)
for i in range(ROUNDS):
    g = links.vertex_groups.new(name=f"belt_{i + 1:02d}")
    g.add([v for v, o in enumerate(owner) if o == i], 1.0, 'REPLACE')
mod = links.modifiers.new("Armature", 'ARMATURE')
mod.object = belt

empty(ID + "_muzzle", C, body, (0, -0.730, BZ), GRIP)
empty(ID + "_grip_l", C, body, (0, -0.300, -0.050), GRIP)


# ---- clips (one NLA track per clip and object, like gun_anims_2) -------------------------------
def clip(name, chans, bone_chans=None):
    byo = {}
    for o, path, ks in chans:
        byo.setdefault(o, []).append((path, ks))
    b_byo = {}
    for o, bname, path, ks in (bone_chans or []):
        b_byo.setdefault(o, []).append((bname, path, ks))
    all_objs = list(dict.fromkeys(list(byo.keys()) + list(b_byo.keys())))
    for o in all_objs:
        rest = {q: tuple(getattr(o, q)) for q in ("location", "rotation_euler", "scale")}
        bone_rest = {}
        if o in b_byo:
            for pb in o.pose.bones:
                bone_rest[pb.name] = (tuple(pb.location), tuple(pb.rotation_euler), tuple(pb.scale))
        ad = o.animation_data_create()
        ad.action = None
        for path, ks in byo.get(o, []):
            for f, v in ks:
                setattr(o, path, v)
                o.keyframe_insert(path, frame=f)
        for bname, path, ks in b_byo.get(o, []):
            pb = o.pose.bones[bname]
            for f, v in ks:
                setattr(pb, path, v)
                pb.keyframe_insert(path, frame=f)
        act = ad.action
        act.name = f"{name}__{o.name}"
        act.use_fake_user = True
        slot = ad.action_slot
        ad.action = None
        tr = ad.nla_tracks.new()
        tr.name = name
        st = tr.strips.new(name, 0, act)
        st.action_slot = slot
        for q, v in rest.items():
            setattr(o, q, v)
        if o in b_byo:
            for pb in o.pose.bones:
                pb.location, pb.rotation_euler, pb.scale = bone_rest[pb.name]


def move(o, ks):
    r = Vector(o.location)
    return (o, "location", [(f, tuple(r + Vector(d))) for f, d in ks])


def turn(o, ks):
    return (o, "rotation_euler", [(f, v) for f, v in ks])


def size(o, ks):
    return (o, "scale", [(f, (s, s, s)) for f, s in ks])


sc = bpy.context.scene
sc.render.fps = 24
# Fire: a short heavy kick; the belt climbs one round into the tray and starts again.
clip("m60_fire", [move(body, [(0, (0, 0, 0)), (1, (0, 0.022, 0.002)), (2, (0, 0.010, 0.001)), (4, (0, 0, 0))]),
                  turn(body, [(0, (0, 0, 0)), (1, (-0.040, 0, 0.006)), (2, (-0.018, 0, -0.004)), (4, (0, 0, 0))])])
up = PITCH * S
clip("m60_fire_belt", [move(belt, [(0, (0, 0, 0)), (3, (-up * 0.35, 0, up * 0.94)), (4, (-up * 0.35, 0, up * 0.94))]),
                       turn(belt, [(0, (0, 0, 0)), (1, (0.05, 0.10, 0)), (3, (-0.03, -0.05, 0)), (4, (0, 0, 0))])])
clip("m60_fire_cover", [turn(cover, [(0, (0, 0, 0)), (1, (0.035, 0, 0)), (2, (0, 0, 0)), (4, (0, 0, 0))])])
# Reload (3.5 s): cover up, old belt off, new belt in, cover shut, charging handle back and forward.
OPEN = 0.98
clip("m60_reload", [
    turn(cover, [(0, (0, 0, 0)), (10, (0, 0, 0)), (16, (OPEN, 0, 0)), (18, (OPEN * 0.94, 0, 0)), (20, (OPEN, 0, 0)), (50, (OPEN, 0, 0)),
                 (55, (0, 0, 0)), (57, (0.06, 0, 0)), (59, (0, 0, 0)), (84, (0, 0, 0))]),
    move(belt, [(0, (0, 0, 0)), (18, (0, 0, 0)), (22, (0.030, 0, 0.004)), (27, (0.060, 0.01, -0.130)), (28, (0.075, 0, -0.080)), (34, (0.070, 0, -0.050)),
                (42, (0.030, 0, 0.022)), (46, (0, 0, 0.006)), (48, (0, 0, 0)), (84, (0, 0, 0))]),
    size(belt, [(0, 1), (24, 1), (27, 0), (32, 0), (35, 1), (84, 1)]),
    move(bolt, [(0, (0, 0, 0)), (65, (0, 0, 0)), (69, (0, 0.062, 0)), (71, (0, 0.062, 0)), (74, (0, 0, 0)), (84, (0, 0, 0))]),
])

# Lobby belt inspection (0-156, 6.50 s, synced with Rambo_lobby_belt):
# cover flips open (24-34), Rambo lifts the articulated belt up to inspect it (46-98) while
# belt_01..15 flex & sway naturally under gravity, seats it back in the tray (98-116),
# slams the cover shut (123-130), and returns cleanly to rest (156).
def _smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


_belt_bone_chans = []
for _bi in range(ROUNDS):
    _bname = f"belt_{_bi + 1:02d}"
    _frac = _bi / max(1, ROUNDS - 1)
    _ks = []
    for _f in range(0, 157, 2):
        if _f <= 46 or _f >= 116:
            _rz = 0.0
        else:
            if _f < 60:
                _env = _smooth((_f - 46) / 14.0)
            elif _f <= 98:
                _env = 1.0
            else:
                _env = 1.0 - _smooth((_f - 98) / 18.0)
            # Gentle outward-proud drape + weighty delayed pendulum sway along the hanging tail!
            _drape = (0.040 if _bi < 4 else (0.055 if _bi < 11 else -0.045)) * _env
            _lift_inertia = -0.110 * math.sin(math.pi * max(0.0, min(1.0, (_f - 46) / 18.0))) * (0.25 + 0.75 * _frac)
            _sway = 0.095 * math.sin(2.0 * math.pi * (_f - 62) / 28.0 - 0.22 * _bi) * (0.15 + 0.85 * _frac) * _env
            _put_inertia = 0.085 * math.sin(math.pi * max(0.0, min(1.0, (_f - 98) / 18.0))) * (0.25 + 0.75 * _frac)
            _rz = _drape + _lift_inertia + _sway + _put_inertia
        _ks.append((_f, (0.0, 0.0, _rz)))
    _belt_bone_chans.append((belt, _bname, "rotation_euler", _ks))

clip(
    "m60_lobby_belt",
    [
        turn(cover, [
            (0, (0, 0, 0)), (24, (0, 0, 0)), (34, (OPEN, 0, 0)), (37, (OPEN * 0.94, 0, 0)), (40, (OPEN, 0, 0)),
            (123, (OPEN, 0, 0)), (130, (0, 0, 0)), (132, (0.055, 0, 0)), (135, (0, 0, 0)), (156, (0, 0, 0)),
        ]),
        move(belt, [
            (0, (0, 0, 0)), (46, (0, 0, 0)),
            (53, (0.1302, 0.0784, -0.0105)),
            (64, (0.3120, 0.1915, -0.0588)),
            (74, (0.3321, 0.1777, -0.0448)),
            (84, (0.3004, 0.1969, -0.0679)),
            (94, (0.3228, 0.1832, -0.0530)),
            (105, (0.1392, 0.0857, -0.0105)),
            (113, (0.006, 0.0, 0.014)),
            (116, (0, 0, 0)), (156, (0, 0, 0)),
        ]),
        turn(belt, [
            (0, (0, 0, 0)), (46, (0, 0, 0)),
            (53, (0.04, 0.12, -0.06)),
            (64, (0.05, 0.18, -0.18)),
            (74, (-0.12, 0.32, -0.04)),
            (84, (0.14, 0.06, -0.24)),
            (94, (0.02, 0.22, -0.14)),
            (105, (0.04, 0.12, -0.06)),
            (116, (0, 0, 0)), (156, (0, 0, 0)),
        ]),
    ],
    bone_chans=_belt_bone_chans,
)

# ---- export ------------------------------------------------------------------------------------
for o in C.objects:
    if o.animation_data:
        for tr in o.animation_data.nla_tracks:
            tr.mute = True
sc.frame_set(0)
vl.update()
for x in vl.objects:
    x.select_set(False)
for x in C.objects:
    x.select_set(True)
vl.objects.active = body
fp = os.path.join(HERE, ID + ".glb")
bpy.ops.export_scene.gltf(filepath=fp, use_selection=True, export_yup=True, export_apply=True, export_extras=True,
                          export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True,
                          export_cameras=False, export_lights=False)
data = open(fp, 'rb').read()
js = json.loads(data[20:20 + struct.unpack('<I', data[12:16])[0]])
pts = [o.matrix_world @ Vector(v) for o in C.objects if o.type == 'MESH' for v in o.bound_box]
print("M60 " + json.dumps({
    "anims": {a["name"]: len(a["channels"]) for a in js.get("animations", [])},
    "tris": sum(len(q.vertices) - 2 for o in C.objects if o.type == 'MESH' for q in o.data.polygons),
    "len": round(max(q.y for q in pts) - min(q.y for q in pts), 3),
    "kb": len(data) // 1024,
    "joints": [len(k["joints"]) for k in js.get("skins", [])],
}))

# ---- previews: side (icon source, muzzle to the left) and 3/4 ----------------------------------
PV = os.path.join(HERE, "previews")
cam = bpy.data.objects["GunCam"]
sc.camera = cam
hidden = {c.name: c.hide_render for c in bpy.data.collections}
for c in bpy.data.collections:
    c.hide_render = c.name != ID
lo = Vector((min(q.x for q in pts), min(q.y for q in pts), min(q.z for q in pts)))
hi = Vector((max(q.x for q in pts), max(q.y for q in pts), max(q.z for q in pts)))
ctr, dim = (lo + hi) / 2, hi - lo
L = max(dim.y, dim.z * 2.4)
cd = cam.data
cd.type = 'ORTHO'
cd.ortho_scale = L * 1.3
sc.render.resolution_x, sc.render.resolution_y = 1200, 500
cam.location = ctr + Vector((1.0, 0, 0))
cam.rotation_euler = Vector((-1, 0, 0)).to_track_quat('-Z', 'Y').to_euler()
sc.render.filepath = os.path.join(PV, ID + ".png")
bpy.ops.render.render(write_still=True)
cd.type = 'PERSP'
cd.lens = 50
at = ctr + Vector((L * 1.75 * 0.62, -L * 1.75 * 0.55, L * 1.75 * 0.42))
cam.location = at
cam.rotation_euler = (ctr - at).to_track_quat('-Z', 'Y').to_euler()
sc.render.resolution_x, sc.render.resolution_y = 1000, 600
sc.render.filepath = os.path.join(PV, ID + "_34.png")
bpy.ops.render.render(write_still=True)
for c in bpy.data.collections:
    c.hide_render = hidden.get(c.name, False)
bpy.ops.wm.save_mainfile()
