# Reward crates of the end of a run (Dec 2026, user request): the map's wooden crate, plain, with colored edges.
#
#   blender -b --factory-startup --python art/props/build_reward_crate.py -- <props folder>
#
# Writes reward_crate.blend and one reward_crate_<rarity>.glb per rarity. Same nodes and clips as the store chests
# (reward_chest_*): the clips are copied from reward_chest.blend, which is only read.
import bpy, bmesh, math, os, sys
from mathutils import Matrix, Vector

OUT = sys.argv[sys.argv.index("--") + 1]
CHESTS = os.path.join(OUT, "reward_chest.blend")
CLIPS = ["chest_shake", "chest_open", "chest_close", "chest_drop"]
W, D, H = 0.94, 0.54, 0.42                                # body (m); front = -Y. A bit chunkier than the map one
LID = 0.05


def linear(hexa):
    c = [int(hexa[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


# Edge color; two colors = gradient from the bottom left to the top right.
RARITIES = {"common": ["#9aa3ad"], "uncommon": ["#3ecf6e"], "epic": ["#b45cff"], "legendary": ["#ffd21a"],
            "mythic": ["#ff1f14", "#ff8a12"]}
LIGHTS = {"common": "#e8eef5", "uncommon": "#3ecf6e", "epic": "#b45cff", "legendary": "#ffd21a", "mythic": "#ff5a1a"}

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
sc = bpy.context.scene
sc.render.fps = 24


def material(name, rgb, rough=0.9, vertex_color=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    m.diffuse_color = (*rgb, 1)
    if vertex_color:
        n = m.node_tree.nodes.new("ShaderNodeVertexColor")
        n.layer_name = "Color"
        m.node_tree.links.new(n.outputs["Color"], b.inputs["Base Color"])
    return m


# Lighter than the map's wood: the menus have no warm lights.
WOOD, WOOD2, INSIDE, METAL, ROPE, EDGE = range(6)
SHARED = [material("RewardCrate_Wood", (0.46, 0.29, 0.135)), material("RewardCrate_Wood2", (0.37, 0.225, 0.10)),
          material("RewardCrate_Inside", (0.05, 0.03, 0.014)), material("RewardCrate_Metal", (0.80, 0.52, 0.12), 0.5),
          material("RewardCrate_Rope", (0.035, 0.03, 0.028))]


def box(bm, lo, hi, mat, bevel=0.006):
    lo, hi = Vector(lo), Vector(hi)
    r = bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation((lo + hi) / 2) @ Matrix.Diagonal((*(hi - lo), 1)))
    faces = {f for v in r["verts"] for f in v.link_faces}
    for f in faces:
        f.material_index = mat
    if bevel:
        bmesh.ops.bevel(bm, geom=list({e for f in faces for e in f.edges}), offset=bevel, segments=1, affect="EDGES",
                        material=mat)


def body(bm):
    x, y, t = W / 2, D / 2, 0.025
    # Dark inside: liner and floor.
    for s in (-1, 1):
        box(bm, (-x + t, min(s * y, s * (y - t)) , 0.05), (x - t, max(s * y, s * (y - t)), H - 0.004), INSIDE, 0)
        box(bm, (min(s * x, s * (x - t)), -y, 0.05), (max(s * x, s * (x - t)), y, H - 0.004), INSIDE, 0)
    box(bm, (-x, -y, 0.04), (x, y, 0.07), INSIDE, 0)
    # Three planks on each side.
    step = (H - 0.05) / 3
    for i in range(3):
        z0, z1 = 0.05 + i * step + 0.004, 0.05 + (i + 1) * step - 0.004
        mat = WOOD2 if i == 1 else WOOD
        for s in (-1, 1):
            a, b = sorted((s * y, s * (y + 0.018)))
            box(bm, (-x, a, z0), (x, b, z1), mat, 0.004)
            a, b = sorted((s * x, s * (x + 0.018)))
            box(bm, (a, -y, z0), (b, y, z1), mat, 0.004)
    # Colored edges: corner posts, top and bottom rails.
    p, out = 0.085, 0.04
    for sx in (-1, 1):
        for sy in (-1, 1):
            a, b = sorted((sx * (x + out), sx * (x + out - p)))
            c, d = sorted((sy * (y + out), sy * (y + out - p)))
            # Hollow corner: two plates, so the post does not show inside the open crate.
            c2, d2 = sorted((sy * (y + out), sy * (y + 0.002)))
            a2, b2 = sorted((sx * (x + out), sx * (x + 0.002)))
            box(bm, (a, c2, 0), (b, d2, H), EDGE)
            box(bm, (a2, c, 0), (b2, d, H), EDGE)
    for z0, z1 in ((0.03, 0.085), (H - 0.05, H - 0.001)):
        for s in (-1, 1):
            a, b = sorted((s * (y + 0.002), s * (y + 0.029)))
            box(bm, (-x, a, z0), (x, b, z1), EDGE, 0.004)
            a, b = sorted((s * (x + 0.002), s * (x + 0.029)))
            box(bm, (a, -y, z0), (b, y, z1), EDGE, 0.004)
    # Lock plate and rope handles.
    box(bm, (-0.05, -y - 0.041, H - 0.125), (0.05, -y - 0.018, H - 0.002), METAL, 0.005)
    for s in (-1, 1):
        ring(bm, s * (x + 0.012), H * 0.60)


def ring(bm, x, z, r=0.082, thick=0.013, seg=8, sides=6):
    """Half-circle rope handle hanging on a side (x = wall)."""
    side = 1 if x > 0 else -1
    rows = []
    for i in range(seg + 1):
        a = math.pi * i / seg
        c = Vector((x + side * math.sin(a) * 0.05, -math.cos(a) * r, z - math.sin(a) * r * 0.9))
        d = Vector((side * math.cos(a) * 0.05, math.sin(a) * r, -math.cos(a) * r * 0.9)).normalized()
        u = d.cross(Vector((side, 0, 0.4))).normalized()
        v = d.cross(u)
        rows.append([bm.verts.new(c + (u * math.cos(k * math.tau / sides) + v * math.sin(k * math.tau / sides)) * thick)
                     for k in range(sides)])
    new = []
    for p, q in zip(rows, rows[1:]):
        for k in range(sides):
            new.append(bm.faces.new((p[k], p[(k + 1) % sides], q[(k + 1) % sides], q[k])))
    for f in new:
        f.material_index = ROPE
        f.smooth = True


def lid(bm):
    """Origin on the back hinge: the lid goes from y=0 to the front (-Y)."""
    x, y0, y1 = W / 2, 0.03, -D - 0.03
    n = 3
    step = (y0 - y1 - 0.09) / n
    for i in range(n):
        a = y0 - 0.045 - i * step
        box(bm, (-x, a - step + 0.004, 0.004), (x, a - 0.004, LID - 0.014), WOOD2 if i == 1 else WOOD, 0.004)
    box(bm, (-x + 0.03, y1 + 0.05, 0.001), (x - 0.03, y0 - 0.05, 0.004), INSIDE, 0)
    for a, b in ((y0, y0 - 0.055), (y1 + 0.055, y1)):
        box(bm, (-x - 0.03, b, 0), (x + 0.03, a, LID), EDGE)
    for s in (-1, 1):
        a, b = sorted((s * (x + 0.03), s * (x - 0.035)))
        box(bm, (a, y1 + 0.05, 0), (b, y0 - 0.05, LID), EDGE)
        a, b = sorted((s * 0.20, s * 0.265))
        box(bm, (a, y1 + 0.05, 0.004), (b, y0 - 0.05, LID - 0.002), EDGE, 0.005)
    box(bm, (-0.035, y1 - 0.016, -0.055), (0.035, y1 + 0.004, LID - 0.012), METAL, 0.005)


def mesh_object(name, build, offset, colors, edge):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    build(bm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if len(colors) > 1:                                   # more vertices on the edges, for a smooth gradient
        for k in (-0.3, -0.1, 0.1, 0.3):
            faces = [f for f in bm.faces if f.material_index == EDGE]
            geom = faces + list({e for f in faces for e in f.edges}) + list({v for f in faces for v in f.verts})
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(k * W, 0, 0), plane_no=(1, 0, 0))
    bm.to_mesh(me)
    bm.free()
    for m in SHARED + [edge]:
        me.materials.append(m)
    if len(colors) > 1:
        attr = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
        a, b = (Vector(linear(c)) for c in colors)
        for poly in me.polygons:
            for li in poly.loop_indices:
                p = me.vertices[me.loops[li].vertex_index].co + Vector(offset)
                t = min(1, max(0, 0.5 + p.x / W * 0.55 + (p.z / H - 0.5) * 0.45))
                t = t * t * (3 - 2 * t)
                t = t ** 1.7                              # linear light looks orange too soon
                attr.data[li].color = (*a.lerp(b, t), 1) if poly.material_index == EDGE else (1, 1, 1, 1)
    o = bpy.data.objects.new(name, me)
    return o


with bpy.data.libraries.load(CHESTS) as (src, dst):
    dst.actions = [f"reward_chest_common_{part}_{clip}" for part in ("pivot", "lid") for clip in CLIPS]
ACTIONS = {a.name: a for a in dst.actions}
for name, a in ACTIONS.items():
    a.name = name.replace("reward_chest_common", "reward_crate")
    a.use_fake_user = True


def animate(o, part):
    ad = o.animation_data_create()
    for clip in CLIPS:
        a = ACTIONS[f"reward_chest_common_{part}_{clip}"]
        track = ad.nla_tracks.new()
        track.name = clip
        strip = track.strips.new(clip, 0, a)
        strip.action_slot = a.slots[0]
        track.mute = True


def make(rarity, i):
    base = "reward_crate_" + rarity
    colors = RARITIES[rarity]
    edge = material("RewardCrate_Edge_" + rarity, linear(colors[0]), 0.55, len(colors) > 1)
    col = bpy.data.collections.new(base)
    sc.collection.children.link(col)
    root = bpy.data.objects.new(base, None)
    pivot = bpy.data.objects.new(base + "_pivot", None)
    light = bpy.data.objects.new(base + "_light", None)
    b = mesh_object(base + "_body", body, (0, 0, 0), colors, edge)
    l = mesh_object(base + "_lid", lid, (0, D / 2, H), colors, edge)
    for o in (root, pivot, b, l, light):
        col.objects.link(o)
        if o.type == "EMPTY":
            o.empty_display_size = 0.1
    pivot.parent = root
    for o in (b, l, light):
        o.parent = pivot
    l.location = (0, D / 2, H)
    light.location = (0, 0, H + 0.08)
    root["rarity"] = rarity
    root["clips"] = CLIPS
    root["drop_impact_frame"] = 8
    root["light"] = {"color": LIGHTS[rarity], "suggested_intensity": 4, "suggested_distance": 3}
    animate(pivot, "pivot")
    animate(l, "lid")
    return root, [root, pivot, b, l, light]


crates = [make(r, i) for i, r in enumerate(RARITIES)]
for root, objs in crates:
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
        for t in (o.animation_data.nla_tracks if o.animation_data else []):
            t.mute = False
    sc.frame_set(24)                                      # end of chest_drop (top track) = closed, on the ground
    bpy.context.view_layer.objects.active = root
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, root.name + ".glb"), export_format="GLB", use_selection=True,
                              export_extras=True, export_animation_mode="NLA_TRACKS", export_yup=True,
                              export_vertex_color="MATERIAL", export_optimize_animation_size=True)
    for o in objs:
        for t in (o.animation_data.nla_tracks if o.animation_data else []):
            t.mute = True
    print("TRIS", root.name, sum(len(p.vertices) - 2 for o in objs if o.type == "MESH" for p in o.data.polygons))
for i, (root, objs) in enumerate(crates):                 # side by side, only in the .blend
    root.location.x = (i - 2) * 1.5
sc.frame_end = 30
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "reward_crate.blend"))
