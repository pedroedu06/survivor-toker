# Bombernite's lobby (Dec 2026, user request). Run it on a miner.blend WITHOUT these additions:
#
#   blender -b <miner without dynamite>.blend --python art/characters/miner_lobby.py -- <out folder>
#
# - Three red sticks of dynamite on the LEFT side of the belt, each in a small leather strap. The front one is the
#   bone `belt_bomb` (hidden while it is in his hand); the hand copy is `hand_bomb` under hand.L
#   (scale 0 in every other clip), its spark `hand_bomb_spark`.
# - The pickaxe (art/weapons/pickaxe.glb, smaller, handle shortened) glued upright to the LEFT (+X) side of
#   the backpack in two leather straps (rivet + sewn tab), head lying front-to-back above the flap, weighted
#   to `spine` (every clip).
# - Miner_lobby_idle (0-64, loop): relaxed breathing, empty hands (the `weapon.R` socket is hidden).
# - Miner_lobby_dynamite (0-104, one-shot): takes the dynamite from the belt, tosses it up and catches
#   it twice, winks and puts it back. Replaces Miner_lobby_heft.
# Writes miner.blend, miner.glb and miner_game.glb in the out folder.
import bpy, bmesh, math, os, shutil, sys
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

OUT = sys.argv[sys.argv.index("--") + 1]
sc = bpy.context.scene
rig, body = bpy.data.objects["TrooperRig"], bpy.data.objects["Miner"]
assert "hand_bomb" not in rig.data.bones, "this miner.blend already has the dynamite"
SOURCE = bpy.data.actions["Miner_lobby_idle"]             # breathing body for both clips
T = Matrix.Translation
UP = Vector((0, 0, 1))
R, H = 0.022, 0.150                                       # stick radius and length (m)
HAND_REST = Vector((0.212, -0.034, 0.15))                 # hand stick center in the rest pose
BELT_Z, BELT_ANGLES, GRAB = 0.222, (84, 104, 124), 0       # degrees from the front toward his left; GRAB = the one he takes


def material(name, rgb, rough=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    m.diffuse_color = (*rgb, 1)
    return m


MATS = [material("Miner_Dynamite", (0.82, 0.035, 0.03), 0.45), material("Miner_DynamiteEnd", (0.45, 0.015, 0.015), 0.5),
        material("Miner_DynamitePaper", (0.93, 0.80, 0.58), 0.7), material("Miner_Fuse", (0.80, 0.66, 0.42), 0.9),
        material("Miner_Spark", (1.0, 0.36, 0.02)), material("Miner_SparkCore", (1.0, 0.88, 0.25)),
        bpy.data.materials["Miner_LeatherDark"], bpy.data.materials["Miner_Steel"]]
FUSE = [Vector((x, 0, H / 2 + z)) for x, z in ((0, -0.002), (0.001, 0.012), (0.006, 0.023), (0.015, 0.029))]
TIP = FUSE[-1] + Vector((0.004, 0, 0.002))


class Builder:
    def __init__(self):
        self.bm = bmesh.new()
        self.dl = self.bm.verts.layers.deform.verify()

    def add(self, verts, mat, group, smooth=True):
        faces = {f for v in verts for f in v.link_faces}
        for v in verts:
            v[self.dl][group] = 1.0
        for f in faces:
            f.material_index, f.smooth = mat, smooth
        bmesh.ops.recalc_face_normals(self.bm, faces=list(faces))

    def stick(self, center, rot, group, spark_group=None, lit=True):
        """One stick of dynamite: red, dark ends, a paper band, a fuse (and a spark if lit)."""
        bm, M = self.bm, T(center) @ rot.to_4x4()
        prof = [(-0.5, 0.80, 1), (-0.465, 1.0, 1), (-0.43, 1.0, 0), (0.20, 1.0, 2), (0.31, 1.0, 0), (0.43, 1.0, 1), (0.465, 1.0, 1), (0.5, 0.80, 1)]
        seg = 18
        rings = [[bm.verts.new(M @ Vector((R * r * math.cos(2 * math.pi * k / seg), R * r * math.sin(2 * math.pi * k / seg), H * h))) for k in range(seg)] for h, r, _ in prof]
        sides = [(bm.faces.new([a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]]), m) for a, b, (_, _, m) in zip(rings, rings[1:], prof) for k in range(seg)]
        caps = [bm.faces.new(rings[0]), bm.faces.new(rings[-1])]
        self.add([v for r in rings for v in r], 1, group)
        for f, m in sides:
            f.material_index = m
        for f in caps:
            f.smooth = False
        fr = []
        for i, p in enumerate(FUSE):
            d = (FUSE[min(i + 1, 3)] - FUSE[max(i - 1, 0)]).normalized()
            side = Vector((0, 1, 0))
            up = d.cross(side)
            fr.append([bm.verts.new(M @ (p + (side * math.cos(a) + up * math.sin(a)) * 0.0038)) for a in (2 * math.pi * k / 8 for k in range(8))])
        for a, b in zip(fr, fr[1:]):
            for k in range(8):
                bm.faces.new([a[k], a[(k + 1) % 8], b[(k + 1) % 8], b[k]])
        bm.faces.new(fr[-1])
        self.add([v for r in fr for v in r], 3, group)
        if lit:
            star = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.011, matrix=M @ T(TIP))["verts"]
            for v in star:
                if len(v.link_edges) == 5:
                    v.co = M @ TIP + (v.co - M @ TIP) * 2.1
            self.add(star, 4, spark_group, False)
            self.add(bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.014, matrix=M @ T(TIP))["verts"], 5, spark_group, False)

    def strap(self, center, out, group, radius=R):
        """A leather loop around a stick (or the pickaxe handle), with a small steel rivet facing `out`."""
        bm = self.bm
        rot = out.to_track_quat("Y", "Z").to_matrix().to_4x4()
        seg, rr, hh = 16, radius + 0.0045, 0.0085
        rings = [[bm.verts.new(T(center) @ rot @ Vector((r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), z))) for k in range(seg)]
                 for r, z in ((rr, -hh), (rr + 0.003, -hh * 0.7), (rr + 0.003, hh * 0.7), (rr, hh))]
        for a, b in zip(rings, rings[1:] + [rings[0]]):
            for k in range(seg):
                bm.faces.new([a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]])
        self.add([v for r in rings for v in r], 6, group)
        rv = bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=5, radius=0.0035, matrix=T(center + out * (rr + 0.003)))["verts"]
        self.add(rv, 7, group)


def mesh_from(builder, groups):
    me = bpy.data.meshes.new("extra")
    builder.bm.to_mesh(me)
    builder.bm.free()
    for m in MATS:
        me.materials.append(m)
    ob = bpy.data.objects.new("extra", me)
    sc.collection.objects.link(ob)
    for g in groups:
        ob.vertex_groups.new(name=g)
    ob.matrix_world = body.matrix_world.copy()
    return ob


# ---------------------------------------------------------------- belt dynamite
bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
names = {g.index: g.name for g in body.vertex_groups}
belt_group = "hips"
sticks = []
for a in BELT_ANGLES:
    d = Vector((math.sin(math.radians(a)), -math.cos(math.radians(a)), 0))
    hit = bvh.ray_cast(d * 0.5 + Vector((0, 0, BELT_Z)), -d)[0]
    c = Vector((hit.x, hit.y, BELT_Z)) + d * (R + 0.006) + Vector((0, 0, 0.018))
    sticks.append((c, d))
GRAB_C, GRAB_D = sticks[GRAB]
GRAB_ROT = Quaternion((0, 1, 0), 0.0)                    # belt sticks stand upright
b = Builder()
for i, (c, d) in enumerate(sticks):
    g = 1 if i == GRAB else 0
    b.stick(c, Matrix.Rotation(-0.10, 3, d.cross(UP)), g, g, lit=False)
    b.strap(Vector((c.x, c.y, BELT_Z)), d, 0)
belt = mesh_from(b, [belt_group, "belt_bomb"])  # (the pickaxe strap is added below)
belt_rot = {i: Matrix.Rotation(-0.10, 3, d.cross(UP)) for i, (c, d) in enumerate(sticks)}

# ---------------------------------------------------------------- pickaxe on the left side of the backpack
# Glued upright to the LEFT (+X) side wall of the backpack in true REST pose (so spine lean in lobby_idle
# does not double-offset it!). Handle runs up the middle of the pack's +X side wall, half sunk into it,
# held by two leather straps (rivet + sewn tab); head lies front-to-back above the top leather flap.
# Scaled down and the handle shortened (only this copy; art/weapons/pickaxe.glb is untouched).
PICK_SCALE = 0.75
PICK_Y = 0.198                                            # flat middle-back of the pack's left (+X) side wall
PICK_HEAD_Z = 0.440                                       # head center, right above the pack's leather flap
PICK_LEN = 0.190                                          # head center to butt: ends at the pack's bottom
PICK_STRAPS_Z = (0.376, 0.296)
prev_pose_pos = rig.data.pose_position
rig.data.pose_position = "REST"
bpy.context.view_layer.update()
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "weapons", "pickaxe.glb"))
pick = bpy.data.objects["pickaxe"]
for o in set(bpy.data.objects) - before - {pick}:
    bpy.data.objects.remove(o)
pick.parent = None
pick.matrix_world = Matrix.Identity(4)
pick.data.transform(Matrix.Diagonal((PICK_SCALE, PICK_SCALE, PICK_SCALE, 1)))
pv = list(pick.data.vertices)
bar = [v.co for v in pv if abs(v.co.x) > 0.08 * PICK_SCALE]
head_y = sum(c.y for c in bar) / len(bar)                  # handle along local Y, head at head_y
sgn = 1 if head_y > 0 else -1                             # local direction from the butt to the head
handle_r = max(abs(v.co.x) for v in pv if abs(v.co.x) < 0.02 and abs(v.co.y - head_y) > 0.1)
neck = head_y - sgn * 0.05                                # shorten the handle below the head's socket
butt = min(v.co.y * sgn for v in pv) * sgn
k = (PICK_LEN - 0.05) / abs(butt - neck)
for v in pv:
    if (v.co.y - neck) * -sgn > 0:
        v.co.y = neck + (v.co.y - neck) * k
# the pack's left (+X) side face in true REST pose along the handle line
face_bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
hi = face_bvh.ray_cast(Vector((0.6, PICK_Y, 0.390)), Vector((-1, 0, 0)))[0]
lo = face_bvh.ray_cast(Vector((0.6, PICK_Y, 0.285)), Vector((-1, 0, 0)))[0]
up = (hi - lo).normalized()                               # follows the side wall's slope
across = Vector((0, 1, 0))                                # front-to-back along the side wall
out = across.cross(up).normalized()
if out.x < 0:
    out.negate()
line0 = lo + out * (handle_r * 0.5)                       # handle axis, half sunk into the +X face


def on_line(z):
    return line0 + up * ((z - line0.z) / up.z)


# local Y (head) -> up, local X (the bar) -> across (+Y front-to-back), local Z -> out (+X)
ax_y = up * sgn
ax_x = (across - ax_y * across.dot(ax_y)).normalized()
rot = Matrix((ax_x, ax_y, ax_x.cross(ax_y))).transposed()
head = on_line(PICK_HEAD_Z)
M = T(head - rot @ Vector((0, head_y, 0))) @ rot.to_4x4()
pick.data.transform(M)
pick.data.update()
pick.vertex_groups.new(name="spine").add(range(len(pv)), 1.0, "REPLACE")
ps = Builder()
for z in PICK_STRAPS_Z:
    c = on_line(z)
    ps.strap(c, out, 0, radius=handle_r - 0.001)
    # a leather tab from the strap into the pack, so it is plainly sewn on
    depth = handle_r * 0.55 + 0.012
    tab_m = Matrix((across, out, up)).transposed().to_4x4()
    tab = bmesh.ops.create_cube(ps.bm, size=1.0, matrix=T(c - out * (depth / 2)) @ tab_m @ Matrix.Diagonal((0.022, depth, 0.017, 1)))["verts"]
    ps.add(tab, 6, 0, False)
pick_strap = mesh_from(ps, ["spine"])
rig.data.pose_position = prev_pose_pos
bpy.context.view_layer.update()

# ---------------------------------------------------------------- hand dynamite
b = Builder()
b.stick(HAND_REST, Matrix.Identity(3), 0, 1)
hand = mesh_from(b, ["hand_bomb", "hand_bomb_spark"])
for o in bpy.context.view_layer.objects:
    o.select_set(o in (belt, hand, pick, pick_strap, body))
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()

# ---------------------------------------------------------------- bones
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
eb = rig.data.edit_bones
for name, parent, at in (("hand_bomb", "hand.L", HAND_REST), ("hand_bomb_spark", "hand_bomb", HAND_REST + TIP), ("belt_bomb", "hips", GRAB_C)):
    e = eb.new(name)
    e.head, e.tail, e.parent, e.use_connect = at, at + Vector((0, 0, 0.05)), eb[parent], False
bpy.ops.object.mode_set(mode="POSE")
pb = rig.pose.bones
for p in pb:
    p.rotation_mode = "QUATERNION"


def use(action):
    rig.animation_data_create()
    rig.animation_data.action = action
    if action and action.slots:
        rig.animation_data.action_slot = action.slots[0]


for a in list(bpy.data.actions):
    if "lobby" in a.name:
        continue
    use(a)
    pb["hand_bomb"].scale = (0, 0, 0)
    for f in sorted({int(a.frame_range[0]), int(a.frame_range[1])}):
        pb["hand_bomb"].keyframe_insert("scale", frame=f, group="hand_bomb")

# ---------------------------------------------------------------- posing helpers
upd = bpy.context.view_layer.update
rest = {x.name: x.matrix_local.copy() for x in rig.data.bones}
axis = {x.name: (x.tail_local - x.head_local).normalized() for x in rig.data.bones}
LEN = {s: (rig.data.bones["upper_arm." + s].length, rig.data.bones["forearm." + s].length) for s in "LR"}
ARM = ("upper_arm.", "forearm.", "hand.")


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * t * (t * (6 * t - 15) + 10)


def key(f, ks):
    """Smoothly eased value through (frame, value) keys."""
    if f <= ks[0][0]:
        return ks[0][1]
    for (a, va), (b2, vb) in zip(ks, ks[1:]):
        if f <= b2:
            return va + (vb - va) * smooth((f - a) / (b2 - a))
    return ks[-1][1]


def put(name, head, rot):
    pb[name].matrix = T(head) @ (rot @ rest[name].to_quaternion().to_matrix()).to_4x4()
    upd()


def ik(s, wrist, hand_rot, pole):
    """Two-bone arm: wrist at `wrist`; `hand_rot` turns the hand from its rest orientation."""
    L1, L2 = LEN[s]
    S = pb["upper_arm." + s].matrix.translation.copy()
    v = wrist - S
    D = min(v.length, L1 + L2 - 0.002)
    v.normalize()
    x = (L1 * L1 - L2 * L2 + D * D) / (2 * D)
    p = (pole - v * pole.dot(v)).normalized()
    E = S + v * x + p * math.sqrt(max(0, L1 * L1 - x * x))
    W = S + v * D
    d = (hand_rot @ axis["hand." + s]).normalized()
    fd = (W - E).normalized()
    # forearm takes half of the hand's twist so the wrist does not tear
    tw = (axis["hand." + s].rotation_difference(d).inverted() @ hand_rot.to_quaternion())
    ang = 2 * math.atan2(Vector(tw[1:]).dot(axis["hand." + s]), tw[0])
    put("upper_arm." + s, S, axis["upper_arm." + s].rotation_difference((E - S).normalized()).to_matrix())
    put("forearm." + s, E, Matrix.Rotation(ang * 0.5, 3, fd) @ axis["forearm." + s].rotation_difference(fd).to_matrix())
    put("hand." + s, W, hand_rot)
    return W


def basis(names):
    return {n: pb[n].matrix_basis.copy() for n in names}


def blend(names, a, b2, w):
    for n in names:
        la, qa, sa = a[n].decompose()
        lb, qb, sb = b2[n].decompose()
        pb[n].matrix_basis = Matrix.LocRotScale(la.lerp(lb, w), qa.slerp(qb, w), sa.lerp(sb, w))
    upd()


# ---- right arm: relaxed, from the gameplay idle (no twist), and the hand socket hidden
RELAX = bpy.data.actions["Miner_idle"]
RIGHT = ["upper_arm.R", "forearm.R", "hand.R"]
RELAX_LEN = int(RELAX.frame_range[1])
relax = []
use(RELAX)
for f in range(RELAX_LEN):
    sc.frame_set(f)
    relax.append(basis(RIGHT))
rig.animation_data.action = None


def right_arm(f):
    for n, m in relax[int(f) % RELAX_LEN].items():
        pb[n].matrix_basis = m
    pb["weapon.R"].matrix_basis = Matrix.Diagonal((0.001, 0.001, 0.001, 1))
    upd()


# ---- the dynamite in the left fist
HOLD_W, HOLD_D = Vector((0.262, -0.070, 0.345)), Vector((0.78, -0.62, 0.05))
POLE_L = Vector((0.55, 0.25, -1))
TILT = Quaternion((0, 1, 0), 0.20) @ Quaternion((1, 0, 0), 0.16)
HANDV = [v.index for v in body.data.vertices if v.groups and names.get(max(v.groups, key=lambda g: g.weight).group) == "hand.L"]
names = {g.index: g.name for g in body.vertex_groups}
HANDV = [v.index for v in body.data.vertices if v.groups and names[max(v.groups, key=lambda g: g.weight).group] == "hand.L"]
seat = None


def fist(d):
    return axis["hand.L"].rotation_difference(d.normalized()).to_matrix()


def grip_seat():
    ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    P = [ev.vertices[i].co.copy() for i in HANDV]
    return sum(P, Vector()) / len(P) + TILT @ Vector((0, 0, 0.026)) - pb["hand.L"].matrix.translation


def show(name, on):
    pb[name].scale = (1, 1, 1) if on else (0, 0, 0)


def put_stick(c, rot):
    show("hand_bomb", True)
    put("hand_bomb", c, rot.to_matrix() if isinstance(rot, Quaternion) else rot)


def spark(f):
    s = 1 + 0.22 * math.sin(2 * math.pi * f / 8) + 0.12 * math.sin(2 * math.pi * f / 3.2)
    pb["hand_bomb_spark"].matrix_basis = Matrix.Rotation(2 * math.pi * f / 32, 4, "Y") @ Matrix.Diagonal((s, s, s, 1))


def look(yaw, pitch):
    m = pb["head"].matrix.copy()
    pb["head"].matrix = T(m.translation) @ (Matrix.Rotation(yaw, 3, "Z") @ Matrix.Rotation(pitch, 3, "X") @ m.to_3x3()).to_4x4()
    upd()


def eyes(wink):
    for n, on in (("head_eyes_open", True), ("head_eye_open_L", not wink), ("head_eye_wink_L", wink), ("head_eyes_blink", False), ("head_face_dead", False), ("head_mouth_alive", True)):
        show(n, on)


def source_pose(f):
    use(SOURCE)
    g = f % 64
    sc.frame_set(int(g), subframe=g - int(g))
    rig.animation_data.action = None
    upd()


def record(frames, name):
    act = bpy.data.actions.new(name)
    use(act)
    last = {}
    for f, fr in enumerate(frames):
        for p in pb:
            loc, q, scl = fr[p.name].decompose()
            if min(abs(x) for x in scl) < 1e-9:
                q = last.get(p.name, Quaternion())
            if p.name in last and last[p.name].dot(q) < 0:
                q.negate()
            last[p.name] = q
            p.location, p.rotation_quaternion, p.scale = loc, q, scl
            for prop in ("location", "rotation_quaternion", "scale"):
                p.keyframe_insert(prop, frame=f, group=p.name)
    act.use_fake_user = True
    return act


def snapshot():
    return {p.name: p.matrix_basis.copy() for p in pb}


# ---------------------------------------------------------------- idle: relaxed, empty hands
idle = []
for f in range(65):
    source_pose(f)
    eyes(False)
    show("hand_bomb", False)
    show("belt_bomb", True)
    right_arm(f)
    idle.append(snapshot())

# ---------------------------------------------------------------- one-shot
N = 104
GRAB_F, BACK_F = 20, 88                                  # stick leaves / returns to the belt
TOSSES = ((40, 54), (62, 76))                            # (release, catch)
LEFT = ["upper_arm.L", "forearm.L", "hand.L"]
belt_top = GRAB_C + Vector((0, 0, H / 2))
REACH_W = belt_top + Vector((0.020, -0.030, 0.030))
REACH_D = Vector((0.30, -0.55, -0.78))


def toss_h(f):
    for r, c in TOSSES:
        if r < f < c:
            u = (f - r) / (c - r)
            return 0.17 * 4 * u * (1 - u), u
    return 0.0, None


def left_wrist(f):
    """Where the left wrist goes, its hand direction and how much of the arm we drive (0 = source)."""
    dip = 0.0
    for r, c in TOSSES:
        dip += -0.03 * math.exp(-((f - (r - 3)) / 2.5) ** 2) + 0.03 * math.exp(-((f - (r + 1)) / 2.0) ** 2) - 0.025 * math.exp(-((f - (c + 2)) / 2.5) ** 2)
    if f < GRAB_F:
        t = smooth((f - 4) / (GRAB_F - 4))
        return REACH_W, REACH_D, t
    if f < GRAB_F + 14:
        t = smooth((f - GRAB_F) / 14)
        return REACH_W.lerp(HOLD_W, t), REACH_D.lerp(HOLD_D, t), 1.0
    if f < BACK_F - 10:
        return HOLD_W + Vector((0, 0, dip)), HOLD_D, 1.0
    if f < BACK_F:
        t = smooth((f - (BACK_F - 10)) / 10)
        return HOLD_W.lerp(REACH_W, t), HOLD_D.lerp(REACH_D, t), 1.0
    return REACH_W, REACH_D, 1 - smooth((f - BACK_F) / 16)


launch = {}
shot = []
for f in range(N + 1):
    source_pose(f)
    pb["spine"].matrix = T(pb["spine"].matrix.translation) @ (Matrix.Rotation(key(f, [(0, 0), (2, 0), (16, 0.10), (26, 0.0), (82, 0.0), (90, 0.10), (102, 0)]), 3, "Z") @ pb["spine"].matrix.to_3x3()).to_4x4()
    upd()
    # head: watches the dynamite
    h, u = toss_h(f)
    watch = key(f, [(0, 0), (8, 0), (24, 1), (82, 1), (96, 0), (N, 0)])
    lift = 0.0 if u is None else 0.25 * math.sin(math.pi * u)
    look(0.50 * watch, (0.05 + lift) * watch)
    eyes(78 <= f < 90)
    right_arm(f)
    # left arm: source pose blended toward the scripted one
    src = basis(LEFT)
    wrist, d, w = left_wrist(f)
    if w > 0:
        ik("L", wrist, fist(d), POLE_L)
        blend(LEFT, src, basis(LEFT), w)
    if seat is None and f >= GRAB_F + 14:
        seat = grip_seat()
    # dynamite
    in_hand = GRAB_F <= f < BACK_F
    show("belt_bomb", not in_hand)
    spark(f)
    if not in_hand:
        show("hand_bomb", False)
    else:
        fist_c = pb["hand.L"].matrix.translation + (seat or grip_seat())
        belt_world = pb["hips"].matrix @ rest["hips"].inverted() @ GRAB_C
        k = min(smooth((f - GRAB_F) / 8), smooth((BACK_F - f) / 6))
        c = belt_world.lerp(fist_c, k)
        rot = belt_rot[GRAB].to_quaternion().slerp(TILT, k)
        if u is not None:
            r, cc = next(t for t in TOSSES if t[0] < f < t[1])
            c = fist_c + UP * h + Vector((0.04, -0.03, 0)) * math.sin(math.pi * u)
            rot = TILT @ Quaternion((0, 1, 0), 2 * math.pi * u)
        put_stick(c, rot)
    shot.append(snapshot())

for a in ("Miner_lobby_idle", "Miner_lobby_heft"):
    bpy.data.actions.remove(bpy.data.actions[a])
ni = record(idle, "Miner_lobby_idle")
record(shot, "Miner_lobby_dynamite")

# ---------------------------------------------------------------- save + export
use(ni)
sc.frame_set(0)
bpy.ops.object.mode_set(mode="OBJECT")
for o in bpy.context.view_layer.objects:
    o.select_set(o in (rig, body))
bpy.context.view_layer.objects.active = rig
glb = os.path.join(OUT, "miner.glb")
bpy.ops.export_scene.gltf(filepath=glb, use_selection=True, export_yup=True, export_animations=True, export_animation_mode="ACTIONS",
                          export_force_sampling=True, export_def_bones=False, export_cameras=False, export_lights=False)
shutil.copyfile(glb, os.path.join(OUT, "miner_game.glb"))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "miner.blend"), compress=True)
print("MINER tris", sum(len(p.vertices) - 2 for p in body.data.polygons), "actions", len(bpy.data.actions))
