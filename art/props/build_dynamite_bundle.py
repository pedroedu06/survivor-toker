# Giant dynamite bundle (Dec 2026, user request with a reference image): 7 sticks, 2 gray bands, a hooked fuse.
#
#   blender -b --factory-startup --python art/props/build_dynamite_bundle.py -- <props folder> <preview frames folder>
#
# One skinned mesh (`DynamiteBundle`) on `DynamiteRig`, flat materials, origin at the base center.
# - DynamiteBundle_lit (0-24, loop): the spark burns at the tip of the fuse.
# - DynamiteBundle_explode (0-72, one-shot): the fuse burns down, the bundle swells and blows up at frame BOOM.
# The explosion parts are modeled TINY inside the middle stick and scaled up by the clip, so the model without
# an animation is just the bundle.
import bpy, bmesh, math, os, random, sys
from mathutils import Matrix, Vector, Euler

OUT, FRAMES = sys.argv[sys.argv.index("--") + 1:][:2]
NAME, FPS = "DynamiteBundle", 24
R, H = 0.14, 0.95                                         # stick radius and height (m)
BOOM, END, LIT = 30, 72, 24
TINY = 0.01
MID = Vector((0, 0, H * 0.5))
T = Matrix.Translation
rnd = random.Random(7)

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
sc = bpy.context.scene
sc.render.fps = FPS


def material(name, rgb, rough=0.45, glow=0.0):
    m = bpy.data.materials.new(NAME + "_" + name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    if glow:
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = glow
    m.diffuse_color = (*rgb, 1)
    return m


MATS = [material("Red", (0.72, 0.062, 0.014)), material("Recess", (0.40, 0.028, 0.008), 0.6),
        material("Band", (0.080, 0.077, 0.100), 0.55), material("Fuse", (0.64, 0.58, 0.56), 0.7),
        material("FireRed", (0.85, 0.10, 0.01), 0.8, 0.7), material("FireOrange", (1.0, 0.30, 0.02), 0.8, 0.8),
        material("FireYellow", (1.0, 0.68, 0.08), 0.8, 0.9), material("Flash", (1.0, 0.93, 0.62), 0.8, 1.0),
        material("Smoke", (0.10, 0.095, 0.10), 0.95), material("SmokeLight", (0.24, 0.225, 0.22), 0.95)]
RED, RECESS, BAND, FUSE, F_RED, F_ORANGE, F_YELLOW, FLASH, SMOKE, SMOKE2 = range(10)

bm = bmesh.new()
dl = bm.verts.layers.deform.verify()
bones = [("root", Vector(), None), ("bundle", Vector(), "root")]   # name, center, parent


def bone(name, center, parent="root"):
    bones.append((name, center.copy(), parent))
    return len(bones) - 1


def paint(verts, mat, group, smooth=True):
    faces = {f for v in verts for f in v.link_faces}
    for v in verts:
        v[dl][group] = 1.0
    for f in faces:
        f.material_index, f.smooth = mat, smooth
    bmesh.ops.recalc_face_normals(bm, faces=list(faces))


def lathe(center, prof, seg):
    """Closed solid of revolution; returns verts and the face rows (one per profile step) + caps."""
    rings = [[bm.verts.new(center + Vector((r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), z))) for k in range(seg)] for r, z in prof]
    rows = [[bm.faces.new([a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]]) for k in range(seg)] for a, b in zip(rings, rings[1:])]
    caps = [bm.faces.new(rings[0]), bm.faces.new(rings[-1])]
    return [v for r in rings for v in r], rows, caps


# ---------------------------------------------------------------- sticks
STICKS = [Vector((0, 0, 0))] + [Vector((2 * R * math.cos(math.radians(a)), 2 * R * math.sin(math.radians(a)), 0)) for a in range(30, 390, 60)]
TOPS = (0.0, 0.012, -0.012, 0.006, -0.008, 0.014, -0.004)
sticks = []
for i, c in enumerate(STICKS):
    top, r = H + TOPS[i], R * 0.99
    g = bone(f"stick_{i}", c + MID, "bundle")
    verts, rows, caps = lathe(c, [(r * .88, 0), (r * .97, .012), (r, .035), (r, top - .035), (r * .97, top - .012), (r * .89, top),
                                  (r * .74, top), (r * .68, top - .012), (r * .66, top - .040)], 20)
    paint(verts, RED, g)
    for f in rows[-1] + [caps[1]]:
        f.material_index = RECESS
    for f in caps:
        f.smooth = False
    sticks.append((f"stick_{i}", c + MID))

# ---------------------------------------------------------------- bands: 6 lobes each, so they can fly apart
def outline(phi, rb):
    return 2 * R * math.cos(phi) + math.sqrt(rb * rb - (2 * R * math.sin(phi)) ** 2)


lobes, STEPS = [], 9
for b, z in enumerate((0.235, 0.715)):
    for i in range(6):
        a0 = math.radians(30 + 60 * i)
        c = Vector((math.cos(a0), math.sin(a0), 0)) * 3 * R + Vector((0, 0, z))
        g = bone(f"band_{b}_{i}", c, "bundle")
        hh, t = 0.088, 0.030
        prof = [(0.0, -hh), (t * .65, -hh), (t, -hh + .014), (t, hh - .014), (t * .65, hh), (0.0, hh)]
        cols = []
        for s in range(STEPS + 1):
            phi = math.radians(-30 + 60 * s / STEPS)
            a = a0 + phi
            cols.append([bm.verts.new(Vector((math.cos(a), math.sin(a), 0)) * outline(phi, R + 0.0015 + o) + Vector((0, 0, z + dz))) for o, dz in prof])
        n = len(prof)
        for p, q in zip(cols, cols[1:]):
            for k in range(n):
                bm.faces.new([p[k], q[k], q[(k + 1) % n], p[(k + 1) % n]])
        ends = [bm.faces.new(cols[0]), bm.faces.new(cols[-1])]
        paint([v for col in cols for v in col], BAND, g)
        for f in ends:
            f.smooth = False
        lobes.append((f"band_{b}_{i}", c))

# ---------------------------------------------------------------- fuse: a hook, in pieces that burn away one by one
def bez(t):
    pts = [Vector(p) for p in ((0, 0, H - .045), (0, 0, H + .28), (0.03, 0, H + .43), (0.20, 0, H + .43), (0.24, 0, H + .20))]
    while len(pts) > 1:
        pts = [a.lerp(b, t) for a, b in zip(pts, pts[1:])]
    return pts[0]


PIECES, SUB, FR = 9, 2, 0.017
fuse = []
for i in range(PIECES):
    ts = [(i + s / SUB) / PIECES for s in range(SUB + 1)]
    g = bone(f"fuse_{i}", bez(ts[0]), "bundle")
    rings = []
    for t in ts:
        d = (bez(min(t + .01, 1)) - bez(max(t - .01, 0))).normalized()
        side = Vector((0, 1, 0)); up = d.cross(side)
        rings.append([bm.verts.new(bez(t) + (side * math.cos(a) + up * math.sin(a)) * FR) for a in (2 * math.pi * k / 10 for k in range(10))])
    for a, b in zip(rings, rings[1:]):
        for k in range(10):
            bm.faces.new([a[k], a[(k + 1) % 10], b[(k + 1) % 10], b[k]])
    ends = [bm.faces.new(rings[0]), bm.faces.new(rings[-1])]
    paint([v for r in rings for v in r], FUSE, g)
    for f in ends:
        f.smooth = False
    fuse.append((f"fuse_{i}", bez(ts[0])))


# ---------------------------------------------------------------- explosion parts (tiny, at MID)
def ball(name, mat, radius, sub=2, spikes=0.0, lumps=0.0, parent="root"):
    g = bone(name, MID, parent)
    vs = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=radius * TINY, matrix=T(MID))["verts"]
    off = [Vector((rnd.uniform(-9, 9), rnd.uniform(-9, 9), rnd.uniform(-9, 9))) for _ in range(1)][0]
    for v in vs:
        d = v.co - MID
        if spikes and len(v.link_edges) == 5:
            d *= 1 + spikes
        if lumps:
            n = d.normalized() * 3.1 + off
            d *= 1 + lumps * math.sin(n.x) * math.sin(n.y + 1.3) * math.sin(n.z + 2.1)
        v.co = MID + d
    paint(vs, mat, g, not spikes)
    return name


ball("spark", F_ORANGE, 0.050, 2, 1.3)
ball("spark_core", FLASH, 0.050, 1)
ball("flash", FLASH, 0.80, 2, 0.95)
fires, smokes, embers = [], [], []
golden = math.pi * (3 - math.sqrt(5))
for i in range(12):                                       # an even dome of fire puffs around a yellow heart
    z = 0.05 + 0.95 * (i + .5) / 12
    a, q = golden * i, math.sqrt(1 - z * z)
    fires.append((ball(f"fire_{i}", (F_ORANGE, F_YELLOW, F_ORANGE, F_RED)[i % 4], rnd.uniform(.54, .72), 3, 0, .22), Vector((q * math.cos(a), q * math.sin(a), z)), rnd.uniform(.85, 1.1)))
fires.append((ball("fire_heart", F_YELLOW, 1.1, 3, 0, .15), Vector((0, 0, .45)), .5))
for i in range(12):
    z = 0.10 + 0.88 * (i + .5) / 12
    a, q = golden * i + .8, math.sqrt(1 - z * z)
    smokes.append((ball(f"smoke_{i}", (SMOKE, SMOKE2, SMOKE)[i % 3], rnd.uniform(.46, .64), 3, 0, .25), Vector((q * math.cos(a), q * math.sin(a), z)), rnd.uniform(.9, 1.15), rnd.randint(0, 6)))
for i in range(12):
    a = 2 * math.pi * (i + rnd.random() * .7) / 12
    embers.append((ball(f"ember_{i}", (F_YELLOW, F_ORANGE)[i % 2], .055, 1), Vector((math.cos(a), math.sin(a), 0)) * rnd.uniform(2.6, 4.6) + Vector((0, 0, rnd.uniform(4.0, 7.5)))))
g, g_in = bone("ring", MID), bone("ring_in", MID)                                     # shock wave on the ground, outer radius 1
seg = 40
rings = [[bm.verts.new(MID + Vector((r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), z)) * TINY) for k in range(seg)] for r, z in ((.84, 0), (.93, .05), (1, 0))]
for a, b in zip(rings, rings[1:]):
    for k in range(seg):
        bm.faces.new([a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]])
paint([v for r in rings for v in r], F_YELLOW, g)
for v in rings[0]:                                        # the inner edge catches up with the outer one: the ring thins out
    v[dl].clear(); v[dl][g_in] = 1.0
for f in {f for r in rings for v in r for f in v.link_faces}:
    if f.normal.z < 0:
        f.normal_flip()

me = bpy.data.meshes.new(NAME)
bm.to_mesh(me); bm.free()
for m in MATS:
    me.materials.append(m)
body = bpy.data.objects.new(NAME, me)
sc.collection.objects.link(body)
for n, _, _ in bones:
    body.vertex_groups.new(name=n)

# ---------------------------------------------------------------- rig
arm = bpy.data.armatures.new("DynamiteRig")
rig = bpy.data.objects.new("DynamiteRig", arm)
sc.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for n, c, p in bones:
    e = arm.edit_bones.new(n)
    e.head, e.tail = c, c + Vector((0, 0, .1))
    if p:
        e.parent = arm.edit_bones[p]
bpy.ops.object.mode_set(mode="OBJECT")
body.parent = rig
body.modifiers.new("Armature", "ARMATURE").object = rig
REST = {b.name: b.matrix_local.copy() for b in arm.bones}
CENTER = {n: c for n, c, _ in bones}
for pb in rig.pose.bones:
    pb.rotation_mode = "QUATERNION"


def put(name, pos=None, rot=None, scale=1.0):
    """Moves a part's center to `pos` (armature space, before its parent moves), turned and scaled around it."""
    c = CENTER[name]
    s = Vector((scale,) * 3) if isinstance(scale, (int, float)) else Vector(scale)
    d = T(c if pos is None else pos) @ (rot.to_4x4() if rot else Matrix.Identity(4)) @ Matrix.Diagonal((*[max(v, 1e-3) for v in s], 1)) @ T(-c)
    rig.pose.bones[name].matrix_basis = REST[name].inverted() @ d @ REST[name]


clamp = lambda v: max(0.0, min(1.0, v))
ramp = lambda f, a, b: clamp((f - a) / (b - a))
out3 = lambda t: 1 - (1 - t) ** 3
smooth = lambda t: t * t * (3 - 2 * t)


def spark(at, f, k=1.0):
    pulse = (1.0, 1.35, .85, 1.2)[f % 4] * k
    put("spark", at, Euler((f * 1.1, f * .7, f * 1.7)).to_matrix(), pulse / TINY)
    put("spark_core", at, None, pulse * .9 / TINY)


def hide_blast(k=1.0):
    for n in ("flash", "ring", "ring_in", *[x[0] for x in fires], *[x[0] for x in smokes], *[x[0] for x in embers]):
        put(n, None, None, k)                             # back to tiny, inside the middle stick


def pose_lit(f):
    hide_blast()
    for n in ("bundle", *[s[0] for s in sticks], *[s[0] for s in lobes], *[s[0] for s in fuse]):
        put(n)
    s = 1 + .012 * math.sin(2 * math.pi * f / LIT)
    put("bundle", None, None, (s, s, 1 / s))
    spark(bez(1), f)


FLY = {}
for i, (n, c) in enumerate(sticks):
    d = Vector((c.x, c.y, 0)).normalized() if i else Vector()
    FLY[n] = (d * rnd.uniform(2.6, 3.6) + Vector((0, 0, 8.0 if not i else rnd.uniform(4.6, 6.4))), Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-.4, .4))).normalized(), rnd.uniform(9, 15))
for n, c in lobes:
    d = Vector((c.x, c.y, 0)).normalized()
    FLY[n] = (d * rnd.uniform(3.4, 5.2) + Vector((0, 0, rnd.uniform(3, 7))), Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))).normalized(), rnd.uniform(12, 20))


def ballistic(c, v, t, floor):
    p = c + v * t + Vector((0, 0, -6.5 * t * t))
    p.z = max(p.z, floor)
    return p


def pose_explode(f):
    hide_blast(1 if f < BOOM else 0)                      # once the sticks are gone nothing may be left at MID
    # fuse
    burn = f / (BOOM - 5)
    left = clamp(1 - burn)
    for i, (n, _) in enumerate(fuse):
        put(n, None, None, clamp(left * PIECES - i) if f < BOOM else 0)
    if burn < 1:
        spark(bez(left), f, 1 + .4 * burn)
    else:
        put("spark", None, None, 0); put("spark_core", None, None, 0)
    # the bundle throbs faster and faster, shakes, squashes and swells
    if f < BOOM:
        t = f / BOOM
        s = 1 + (.015 + .06 * t * t) * max(0, math.sin(2 * math.pi * (1.0 * t + 3.2 * t * t)))
        shake = .022 * ramp(f, 12, BOOM - 3)
        w, h = s, s
        if f >= BOOM - 5:
            q = f - (BOOM - 5)
            w, h = ((1.06, .92), (1.12, .84), (1.10, .90), (1.16, 1.06), (1.24, 1.16))[q]
        put("bundle", Vector((shake * (-1) ** f, shake * .7 * (-1) ** (f // 2), 0)), Euler((0, shake * 1.6 * (-1) ** f, 0)).to_matrix(), (w, w, h))
        for n, _ in sticks + lobes:
            put(n)
        return
    put("bundle")
    t = (f - BOOM + 1) / FPS
    for n, c in sticks + lobes:
        v, ax, w = FLY[n]
        is_stick = n[0] == "s"
        k = 1 - smooth(ramp(f, 48, 58)) if is_stick else 1 - smooth(ramp(f, 44, 54))
        put(n, ballistic(c, v, t, R if is_stick else .08), Matrix.Rotation(w * min(t, .95), 3, ax), k * (.8 if is_stick else 1))
    # flash: a spiky star for 4 frames
    k = {0: .75, 1: 1.45, 2: 1.75, 3: .9}.get(f - BOOM, 0)
    if k:
        put("flash", MID, Euler((.3 * f, .2, .5 * f)).to_matrix(), k / TINY)
    # shock ring on the floor
    if f < BOOM + 11:
        q = (f - BOOM + 1) / 11
        rr = .4 + 3.1 * out3(q)
        put("ring", Vector((0, 0, .03)), None, (rr / TINY, rr / TINY, 1.6 * (1 - q) / TINY + .01))
        ri = rr * (1 + .19 * q ** 1.5)
        put("ring_in", Vector((0, 0, .03)), None, (ri / TINY, ri / TINY, 1.6 * (1 - q) / TINY + .01))
        if q >= .999:
            put("ring", None, None, 0); put("ring_in", None, None, 0)
    # fire: bursts out, hangs, shrinks into the smoke
    for i, (n, d, reach) in enumerate(fires):
        g = out3(ramp(f, BOOM - 1, BOOM + 6))
        k = g * (1 + .10 * math.sin(f * .9 + i)) * (1 - smooth(ramp(f, BOOM + 7 + i % 3, BOOM + 15 + i % 4)))
        p = d * reach * 1.3 * g + Vector((0, 0, .25 + .5 * ramp(f, BOOM, BOOM + 16)))
        put(n, p if k > .02 else None, Euler((.05 * f, i, .04 * f)).to_matrix(), k / TINY if k > .02 else 0)
    # smoke: comes out of the fire, rises, thins out puff by puff
    for i, (n, d, reach, late) in enumerate(smokes):
        g = out3(ramp(f, BOOM + 3, BOOM + 14))
        k = g * (1 - smooth(ramp(f, BOOM + 19 + late, BOOM + 34 + late)))
        p = Vector((d.x * 1.45, d.y * 1.45, d.z * 1.3)) * reach * g + Vector((0, 0, .3 + 1.15 * ramp(f, BOOM + 3, END) ** .8))
        put(n, p if k > .02 else None, Euler((.03 * f, i, .025 * f)).to_matrix(), k * 1.05 / TINY if k > .02 else 0)
    for i, (n, v) in enumerate(embers):
        k = 1 - ramp(f, BOOM + 14 + i % 5, BOOM + 22 + i % 5)
        put(n, ballistic(MID, v, t, .05) if k > .02 else None, None, k / TINY if k > .02 else 0)
    if f == END:                                          # nothing left on screen
        for n in ("bundle", *CENTER):
            if n != "root":
                put(n, None, None, 0)


def record(name, pose, last):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data_create().action = act
    for f in range(last + 1):
        pose(f)
        for pb in rig.pose.bones:
            for path in ("location", "rotation_quaternion", "scale"):
                pb.keyframe_insert(path, frame=f)
    return act


rig.animation_data_create()
lit = record(NAME + "_lit", pose_lit, LIT)
boom = record(NAME + "_explode", pose_explode, END)

for o in bpy.context.selected_objects:
    o.select_set(False)
rig.animation_data.action = lit
sc.frame_set(0)
rig.select_set(True); body.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "dynamite_bundle.glb"), use_selection=True, export_yup=True, export_animations=True,
                          export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_cameras=False, export_lights=False)

# ---------------------------------------------------------------- preview stage (kept in the .blend, not exported)
sc.world = bpy.data.worlds.new("W"); sc.world.use_nodes = True
sc.world.node_tree.nodes["Background"].inputs[0].default_value = (.62, .68, .76, 1)
sc.world.node_tree.nodes["Background"].inputs[1].default_value = .7
bpy.ops.mesh.primitive_plane_add(size=40)
floor = bpy.context.object; floor.name = "Floor"; floor.data.materials.append(material("PreviewFloor", (.36, .40, .34), 1))
sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN")); sc.collection.objects.link(sun)
sun.data.energy, sun.data.angle, sun.rotation_euler = 3.0, .15, (.75, .15, .6)
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(cam); sc.camera = cam


def look(pos, at, lens):
    cam.location = pos; cam.data.lens = lens
    cam.rotation_euler = (Vector(at) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()


engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
sc.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
sc.eevee.taa_render_samples = 16
sc.view_settings.view_transform = "Standard"
os.makedirs(FRAMES, exist_ok=True)


def shot(name, w, h):
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.filepath = os.path.join(FRAMES, name); bpy.ops.render.render(write_still=True)


look((0.35, -3.6, 1.55), (0.02, 0, .66), 60)
rig.data.pose_position = "REST"; shot("model.png", 720, 720)
rig.data.pose_position = "POSE"; sc.frame_set(1); shot("lit.png", 720, 720)
rig.animation_data.action = boom
look((0.6, -8.2, 3.6), (0, 0, 1.15), 48)
for f in range(0, END + 1, 2):
    sc.frame_set(f); shot(f"ex_{f:02d}.png", 480, 400)
sc.frame_start, sc.frame_end = 0, END
sc.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "dynamite_bundle.blend"), compress=True)
me.calc_loop_triangles()
print("BUNDLE tris", len(me.loop_triangles), "bones", len(bones), "size", [round(v, 3) for v in body.dimensions])
