"""Builds art/maps/snow_base.blend (the Snow map) from a copy of start_base.blend.

Run in the background (opens the Forest, saves snow_base.blend and exports snow_base.glb):
    blender -b art/maps/start_base.blend --python art/maps/build_snow_base.py
then `bun run import-map snow_base`.

What it does (same layout, spawns, base and collision as the Forest map):
- ground and ground patches become snow (soft blue-white, not pure white);
- tree crowns keep their leaves (a little frosted) and every one gets snow on its upper part;
- every bush (the `bushes` object and the low bushes inside the grove canopies) becomes a
  snow mound in the same spot, so the hiding grid stays where the bushes were;
- snow details on the base: patches on the floor, drifts against the walls outside, snow on the
  turret block ends (walls and doors are swapped by code, so they stay as they are);
- an igloo in the north-east grove (the Forest camp spot) and a snowman with a shovel (south-east grove), each with a col_box_*;
- a frozen lake in the north-west (`ice_lake`): the player slides on it. The importer reads its
  ellipse from the mesh, so move or resize it here.
"""

import math

import bmesh
import bpy
from mathutils import Euler, Vector

SNOW = (0.578, 0.658, 0.760)  # sRGB ~ (200, 212, 226): soft, not glaring
SNOW_SHADE = (0.479, 0.565, 0.686)  # sRGB ~ (184, 198, 216)
SNOW_COVER = (0.680, 0.745, 0.835)  # sRGB ~ (216, 225, 236): caps and mounds
SNOW_BLOCK = (0.730, 0.791, 0.871)  # sRGB ~ (222, 230, 240): igloo blocks, loose snow piles
ICE = (0.305, 0.578, 0.753)
FROST = (0.55, 0.62, 0.72)  # leaves are mixed a bit toward this

IGLOO_AT = Vector((25.5, 16.6, 0.0))  # north-east grove, where the Forest has its camp
SNOWMAN_AT = Vector((16.3, -16.3, 0.0))  # clearing in the south-east grove
LAKE_AT = Vector((-12.6, 21.5, 0.0))  # spot picked by the user
LAKE_RX, LAKE_RY = 3.4, 2.5
# Mounds that were around the lake, spread over emptier parts of the map: (from, to).
MOVED_MOUNDS = (
    ((-17.1, 21.2), (-13.5, 7.5)),
    ((-19.0, 23.3), (17.5, 6.0)),
    ((-7.8, 20.8), (22.5, -6.0)),
    ((-9.6, 24.5), (3.5, -14.5)),
)


def mat(name, color, rename_from=None):
    m = bpy.data.materials.get(name)
    if m is None and rename_from and bpy.data.materials.get(rename_from):
        m = bpy.data.materials[rename_from]
        m.name = name
    if m is None:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Roughness'].default_value = 0.9
    m.diffuse_color = (*color, 1.0)
    return m


def frost(name, amount):
    m = bpy.data.materials[name]
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    c = bsdf.inputs['Base Color'].default_value
    mixed = [c[i] * (1 - amount) + FROST[i] * amount for i in range(3)]
    bsdf.inputs['Base Color'].default_value = (*mixed, 1.0)
    m.diffuse_color = (*mixed, 1.0)


def link(obj, coll='map'):
    bpy.data.collections[coll].objects.link(obj)
    return obj


def remove_object(name):
    o = bpy.data.objects.get(name)
    if o:
        bpy.data.objects.remove(o, do_unlink=True)


def islands(bm):
    """Loose parts of a bmesh: lists of verts."""
    bm.verts.ensure_lookup_table()
    seen = set()
    out = []
    for v in bm.verts:
        if v.index in seen:
            continue
        stack = [v]
        seen.add(v.index)
        part = []
        while stack:
            x = stack.pop()
            part.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y.index not in seen:
                    seen.add(y.index)
                    stack.append(y)
        out.append(part)
    return out


def footprint(verts):
    xs = [v.co.x for v in verts]
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    return (min(xs), min(ys), max(xs), max(ys), max(zs))


def cluster(rects, gap=0.4):
    """Merges overlapping footprints (a bush is several loose parts)."""
    groups = []
    for r in rects:
        r = list(r)
        merged = True
        while merged:
            merged = False
            for g in groups:
                if r[0] <= g[2] + gap and g[0] <= r[2] + gap and r[1] <= g[3] + gap and g[1] <= r[3] + gap:
                    r = [min(r[0], g[0]), min(r[1], g[1]), max(r[2], g[2]), max(r[3], g[3]), max(r[4], g[4])]
                    groups.remove(g)
                    merged = True
                    break
        groups.append(r)
    return groups


def drop_bottom(bm, verts, z):
    """Deletes the faces squashed flat on the ground (never seen)."""
    if z is None:
        return
    flat = [f for f in {f for v in verts for f in v.link_faces} if all(v.co.z <= z + 1e-5 for v in f.verts)]
    bmesh.ops.delete(bm, geom=flat, context='FACES')


def add_lump(bm, center, radius, height, subdiv, seed, mat_index=0, cut=0.0, smooth=False):
    """Squashed icosphere sitting on the ground (bottom cut flat)."""
    res = bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    verts = res['verts']
    rnd = math.sin(seed * 12.9898) * 43758.5453
    for i, v in enumerate(verts):
        j = 1.0 + 0.08 * math.sin(rnd + i * 1.7)
        v.co.x = v.co.x * radius * j + center.x
        v.co.y = v.co.y * radius * j + center.y
        z = v.co.z
        v.co.z = max(z, -cut) * height + center.z
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mat_index
        f.smooth = smooth
    drop_bottom(bm, verts, center.z if cut <= 0 else None)


# ---------------------------------------------------------------- cleanup
for s in list(bpy.data.scenes):
    if s.name != 'Scene':
        bpy.data.scenes.remove(s)
prefabs = bpy.data.collections.get('prefabs')
if prefabs:
    for o in list(prefabs.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.collections.remove(prefabs)
for n in ('base_snow', 'igloo', 'snowman', 'lake_rim', 'ice_lake', 'col_box_igloo', 'col_box_snowman'):
    remove_object(n)

# ---------------------------------------------------------------- materials
m_snow = mat('Map_Snow', SNOW, rename_from='Map_Grass')
m_shade = mat('Map_SnowShade', SNOW_SHADE, rename_from='Map_GrassDark')
m_cover = mat('Map_SnowCover', SNOW_COVER)
m_ice = mat('Map_Ice', ICE)
m_ice_light = mat('Map_IceLight', (0.451, 0.680, 0.815))
# The game cuts a hole around the player in every material of the tree crowns and mounds
# (SnowCover, Leaf*), so props must not share those: they get their own.
m_block = mat('Map_SnowBlock', SNOW_BLOCK)
m_scarf = mat('Map_Scarf', (0.50, 0.035, 0.035))
if not bpy.data.materials['Map_Leaf'].get('frosted'):
    for name, amount in (('Map_Leaf', 0.18), ('Map_Leaf2', 0.22), ('Map_Leaf3', 0.15)):
        frost(name, amount)
    bpy.data.materials['Map_Leaf']['frosted'] = True

# ---------------------------------------------------------------- tree crowns: snow on top
for o in bpy.data.objects:
    if not o.name.startswith('trees_canopy_'):
        continue
    me = o.data
    if 'Map_SnowCover' not in [m.name for m in me.materials if m]:
        me.materials.append(m_cover)
    cover = [m.name for m in me.materials].index('Map_SnowCover')
    bm = bmesh.new()
    bm.from_mesh(me)
    # The low loose parts are the grove bushes: they become mounds in `bushes`.
    low = []
    tops = []
    for part in islands(bm):
        fp = footprint(part)
        if fp[4] <= 1.3:
            low.append(fp)
            bmesh.ops.delete(bm, geom=part, context='VERTS')
        else:
            tops.append((part, min(v.co.z for v in part), fp[4]))
    if 'low_bushes' not in o:  # first run only: later runs find no low parts left
        o['low_bushes'] = [list(r) for r in low]
    # Every crown part gets snow: it is cut by a slightly tilted plane and all above it is snow.
    # Pines are stacks of cones (10 faces each), so each tier gets its own snow and green skirt.
    for i, (part, zmin, zmax) in enumerate(tops):
        faces = {f for v in part for f in v.link_faces}
        tall = zmax - zmin > 1.2 * (max(v.co.x for v in part) - min(v.co.x for v in part))  # poplars
        k = (0.36 if len(faces) <= 12 else 0.6 if tall else 0.73) + 0.05 * math.sin(i * 2.3)
        mid = sum((v.co for v in part), Vector()) / len(part)
        co = Vector((mid.x, mid.y, zmin + (zmax - zmin) * k))
        no = Vector((0.22 * math.sin(i * 1.9), 0.22 * math.cos(i * 3.1), 1)).normalized()
        edges = {e for f in faces for e in f.edges}
        cut = bmesh.ops.bisect_plane(bm, geom=[*part, *edges, *faces], plane_co=co, plane_no=no)
        for f in {g for g in cut['geom'] if isinstance(g, bmesh.types.BMFace)}:
            if (f.calc_center_median() - co).dot(no) > 0:
                f.material_index = cover
    bm.to_mesh(me)
    bm.free()

# ---------------------------------------------------------------- bushes -> snow mounds
bushes = bpy.data.objects['bushes']
if 'bush_rects' not in bushes:  # first run: the Forest bushes; later runs reuse them
    bm = bmesh.new()
    bm.from_mesh(bushes.data)
    bushes['bush_rects'] = [list(footprint(p)) for p in islands(bm)]
    bm.free()
rects = [tuple(r) for r in bushes['bush_rects']]
for o in bpy.data.objects:
    for r in o.get('low_bushes', []):
        rects.append(tuple(r))
groups = cluster(rects)
me = bushes.data
if me.shape_keys:
    bushes.shape_key_clear()
me.materials.clear()
me.materials.append(m_cover)
bm = bmesh.new()
moved = 0
for i, g in enumerate(groups):
    c = Vector(((g[0] + g[2]) / 2, (g[1] + g[3]) / 2, 0))
    for (fx, fy), to in MOVED_MOUNDS:
        if math.hypot(c.x - fx, c.y - fy) < 0.8:
            c = Vector((*to, 0))
            moved += 1
    r = max(0.6, max(g[2] - g[0], g[3] - g[1]) / 2)
    h = max(0.8, min(0.95, g[4]))
    add_lump(bm, c, r * 1.15, h, 2, i, cut=0.0, smooth=True)
    side = Vector((math.cos(i * 2.4), math.sin(i * 2.4), 0)) * r * 0.8
    add_lump(bm, c + side, r * 0.65, h * 0.55, 2, i + 50, cut=0.0, smooth=True)
bm.to_mesh(me)
bm.free()
assert moved == len(MOVED_MOUNDS), moved
if bushes.animation_data:
    bushes.animation_data_clear()

# ---------------------------------------------------------------- base snow
floor = bpy.data.objects['floor']
floor_top = max((floor.matrix_world @ v.co).z for v in floor.data.vertices)
bm = bmesh.new()
# patches on the floor (inside, near the walls)
for i, (x, y, r) in enumerate(
    ((-4.3, 4.0, 0.8), (4.4, 3.6, 0.6), (3.9, -4.3, 0.9), (-4.6, -3.2, 0.55), (1.2, 5.0, 0.5))
):
    add_lump(bm, Vector((x, y, floor_top - 0.02)), r, 0.06, 2, i + 100, cut=0.0, smooth=True)
# drifts against the walls, outside
for side in range(4):
    a = side * math.pi / 2
    for along in (-2.6, 2.6):
        out = Vector((math.cos(a), math.sin(a), 0))
        tang = Vector((-math.sin(a), math.cos(a), 0))
        c = out * 6.75 + tang * along
        res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        for v in res['verts']:
            lx, ly, lz = v.co.x, v.co.y, max(v.co.z, 0.0)
            p = c + tang * (lx * 1.35) + out * (ly * 0.45)
            v.co = Vector((p.x, p.y, lz * 0.32))
# snow on the two ends of each turret block (the turret sits in the middle)
for o in bpy.data.objects:
    if not o.name.startswith('turret_block_'):
        continue
    top = max((o.matrix_world @ v.co).z for v in o.data.vertices)
    yaw = o.matrix_world.to_euler().z
    tang = Vector((math.cos(yaw), math.sin(yaw), 0))
    for s in (-1, 1):
        c = o.matrix_world.translation + tang * (0.78 * s)
        res = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
        for v in res['verts']:
            p = c + tang * (v.co.x * 0.22) + Vector((-tang.y, tang.x, 0)) * (v.co.y * 0.5)
            v.co = Vector((p.x, p.y, top - 0.02 + max(v.co.z, 0.0) * 0.12))
bm.normal_update()
for f in bm.faces:
    f.smooth = False
    if f.normal.z < 0:  # the drifts are built mirrored; the game culls back faces
        f.normal_flip()
me = bpy.data.meshes.new('base_snow')
bm.to_mesh(me)
bm.free()
me.materials.append(m_snow)
link(bpy.data.objects.new('base_snow', me))

# ---------------------------------------------------------------- igloo
# Thick bevelled snow blocks laid in staggered rows over a shade-colored core (the joints), an
# arched tunnel made the same way, and loose snow on top and around the base.
bm = bmesh.new()
R = 1.6
SNOW_I, BLOCK_I, SHADE_I, DARK_I = 0, 1, 2, 3


def block(surface, u0, u1, v0, v1, nu, nv, mi, gap=0.01, bevel=0.035, depth=0.06):
    """One block: a curved grid on `surface(u, v, depth_in)` with bevelled edges going in.

    u, v are in meters-ish units of the surface; gap/bevel are in the same units."""
    u0, u1, v0, v1 = u0 + gap, u1 - gap, v0 + gap, v1 - gap
    us = [u0] + [u0 + bevel + (u1 - u0 - 2 * bevel) * i / nu for i in range(nu + 1)] + [u1]
    vs = [v0] + [v0 + bevel + (v1 - v0 - 2 * bevel) * i / nv for i in range(nv + 1)] + [v1]
    grid = []
    for j, v in enumerate(vs):
        row = []
        for i, u in enumerate(us):
            rim = i in (0, len(us) - 1) or j in (0, len(vs) - 1)
            row.append(bm.verts.new(surface(u, v, depth if rim else 0.0)))
        grid.append(row)
    for j in range(len(vs) - 1):
        for i in range(len(us) - 1):
            # (u, v) are laid out so this order faces out of the surface
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            f.material_index = mi
            f.smooth = 0 < i < len(us) - 2 and 0 < j < len(vs) - 2


ROWS = (17, 16, 14, 11)  # blocks per row, bottom to top
TOP = math.radians(62)  # the rows stop here; loose snow covers the top
tunnel_len, tr = 1.15, 0.74
n_block = 0
for r, n in enumerate(ROWS):
    a0, a1 = TOP * r / len(ROWS), TOP * (r + 1) / len(ROWS)
    ring = R * math.cos((a0 + a1) / 2)  # u in meters at the middle of the row

    def dome(u, v, d, ring=ring):
        a, b = v / R, u / ring
        q = R - d
        return IGLOO_AT + Vector((q * math.cos(a) * math.cos(b), q * math.cos(a) * math.sin(b), q * math.sin(a)))

    step = 2 * math.pi / n
    for c in range(n):
        b0 = (c + (r % 2) * 0.5) * step
        mid_x = R * math.cos((a0 + a1) / 2) * math.cos(b0 + step / 2)
        if r == 0 and math.sin(b0 + step / 2) < 0 and abs(mid_x) < 0.3:
            continue  # hidden inside the tunnel
        n_block += 1
        block(dome, b0 * ring, (b0 + step) * ring, a0 * R, a1 * R, 3, 2, SNOW_I if n_block % 4 == 0 else BLOCK_I)
# core (joints)
res = bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=14, radius=R - 0.045)
core = res['verts']
for v in core:
    v.co.z = max(v.co.z, 0.0)
    v.co += IGLOO_AT
for f in {f for v in core for f in v.link_faces}:
    f.material_index = SHADE_I
    f.smooth = True
drop_bottom(bm, core, 0.0)


def dome_snow(count, rim, lift, wobble, seed):
    """Loose snow lying on top of the dome, with an uneven rim."""
    rings = 5
    center = bm.verts.new(IGLOO_AT + Vector((0, 0, R + lift)))
    prev = None
    for k in range(1, rings + 1):
        row = []
        for i in range(count):
            b = i / count * 2 * math.pi
            edge = rim * (1 + wobble * math.sin(b * 3 + seed) + wobble * 0.7 * math.sin(b * 5 + seed * 2))
            a = math.pi / 2 - edge * k / rings
            q = R + (lift * (1 - (k / rings) ** 3) if k < rings else -0.05)
            row.append(bm.verts.new(IGLOO_AT + Vector((q * math.cos(a) * math.cos(b), q * math.cos(a) * math.sin(b), q * math.sin(a)))))
        for i in range(count):
            j = (i + 1) % count
            f = bm.faces.new((center, row[i], row[j]) if prev is None else (prev[i], row[i], row[j], prev[j]))
            f.material_index = BLOCK_I
            f.smooth = True
        prev = row


dome_snow(28, 0.64, 0.08, 0.09, 1.0)

# entrance tunnel toward the camera (-Y): 3 rings of arch blocks
y_in, y_out = -R + 0.25, -R + 0.25 - tunnel_len


def arch(u, v, d):
    t = math.pi - u / tr  # left to right over the top, seen from the front
    q = tr - d
    return IGLOO_AT + Vector((q * math.cos(t), y_out + v, q * math.sin(t) * 1.08))


arch_len = math.pi * tr
for k in range(3):
    n = 7
    off = 0.5 if k % 2 else 0.0
    v0, v1 = tunnel_len * k / 3, tunnel_len * (k + 1) / 3
    for c in range(-1, n + 1):
        u0 = max(0.0, (c + off) / n * arch_len)
        u1 = min(arch_len, (c + off + 1) / n * arch_len)
        if u1 - u0 < 0.15:
            continue
        n_block += 1
        block(arch, u0, u1, v0, v1, 2, 1, SNOW_I if n_block % 4 == 0 else BLOCK_I)
# arch core, front lip, inner wall and the dark doorway at the back
SEG = 16


def arc(q, y):
    return [
        bm.verts.new(IGLOO_AT + Vector((q * math.cos(t), y, q * math.sin(t) * 1.08)))
        for t in (math.pi - i / SEG * math.pi for i in range(SEG + 1))
    ]


def strip(a, b, mi):
    for i in range(SEG):
        f = bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        f.material_index = mi
        f.smooth = False


IN = tr - 0.2
strip(arc(tr - 0.05, y_out + 0.03), arc(tr - 0.05, y_in), SHADE_I)
strip(arc(IN, y_out + 0.03), arc(tr - 0.05, y_out + 0.03), BLOCK_I)
strip(arc(IN, y_out + 0.14), arc(IN, y_out + 0.03), SHADE_I)
back = arc(IN, y_out + 0.14)
f = bm.faces.new(back)
f.material_index = DARK_I
f.normal_update()
if f.normal.y > 0:
    f.normal_flip()

# drift of loose snow around the base, higher and lower in places
COUNT = 36
prev = None
for q, z in ((R - 0.1, 0.34), (R + 0.06, 0.25), (R + 0.24, 0.1), (R + 0.46, 0.0)):
    row = []
    for i in range(COUNT):
        b = i / COUNT * 2 * math.pi
        w = 1 + 0.3 * math.sin(b * 4 + 0.6) + 0.18 * math.sin(b * 7)
        qq = R + (q - R) * (w if q > R else 1)
        row.append(bm.verts.new(IGLOO_AT + Vector((qq * math.cos(b), qq * math.sin(b), z * w))))
    if prev:
        for i in range(COUNT):
            j = (i + 1) % COUNT
            f = bm.faces.new((prev[i], row[i], row[j], prev[j]))
            f.material_index = BLOCK_I
            f.smooth = True
    prev = row
# two small piles beside the entrance
add_lump(bm, IGLOO_AT + Vector((-0.95, y_out + 0.2, 0)), 0.36, 0.26, 2, 3, mat_index=BLOCK_I, smooth=True)
add_lump(bm, IGLOO_AT + Vector((0.98, y_out + 0.45, 0)), 0.42, 0.32, 2, 4, mat_index=BLOCK_I, smooth=True)
me = bpy.data.meshes.new('igloo')
bm.to_mesh(me)
bm.free()
for m in (m_snow, m_block, m_shade, bpy.data.materials['Map_MetalDark']):
    me.materials.append(m)
link(bpy.data.objects.new('igloo', me))

# ---------------------------------------------------------------- frozen lake
def lake(k, a, z=0.0):
    return LAKE_AT + Vector((math.cos(a) * LAKE_RX * k, math.sin(a) * LAKE_RY * k, z))


# Grass tufts (now ice spikes) would poke through the ice.
detail = bpy.data.objects['ground_detail']
bm = bmesh.new()
bm.from_mesh(detail.data)
for part in islands(bm):
    fp = footprint(part)
    dx = ((fp[0] + fp[2]) / 2 - LAKE_AT.x) / (LAKE_RX + 0.6)
    dy = ((fp[1] + fp[3]) / 2 - LAKE_AT.y) / (LAKE_RY + 0.6)
    if dx * dx + dy * dy < 1 and fp[2] - fp[0] < 1.0:
        bmesh.ops.delete(bm, geom=part, context='VERTS')
bm.to_mesh(detail.data)
bm.free()

# The ice: an exact ellipse (its bounding box is the sliding zone), lighter toward the edge, with
# white cracks and shine streaks on top.
N = 40
ICE_Z = 0.03
bm = bmesh.new()
mid = [bm.verts.new(lake(0.72 + 0.05 * math.sin(i * 1.3), i / N * 2 * math.pi, ICE_Z)) for i in range(N)]
edge = [bm.verts.new(lake(1.0, i / N * 2 * math.pi, ICE_Z)) for i in range(N)]
bm.faces.new(mid).material_index = 0
for i in range(N):
    j = (i + 1) % N
    bm.faces.new((mid[i], edge[i], edge[j], mid[j])).material_index = 1


def streak(points, width, mi):
    """A thin flat line on the ice, tapered at both ends. Points are in lake units (-1..1)."""
    pts = [LAKE_AT + Vector((x * LAKE_RX, y * LAKE_RY, ICE_Z + 0.012)) for x, y in points]
    last = len(pts) - 1
    left, right = [], []
    for i, p in enumerate(pts):
        d = (pts[min(last, i + 1)] - pts[max(0, i - 1)]).normalized()
        w = width / 2 * (0.25 if i in (0, last) else 1)
        side = Vector((-d.y, d.x, 0)) * w
        left.append(bm.verts.new(p + side))
        right.append(bm.verts.new(p - side))
    for i in range(last):
        f = bm.faces.new((right[i], right[i + 1], left[i + 1], left[i]))
        f.material_index = mi


streak(((-0.62, 0.30), (-0.36, 0.12), (-0.20, 0.20), (0.06, -0.06), (0.30, 0.02), (0.52, -0.24)), 0.07, 2)
streak(((-0.20, 0.20), (-0.12, 0.46), (0.04, 0.60)), 0.05, 2)
streak(((0.06, -0.06), (0.0, -0.36), (-0.16, -0.58)), 0.05, 2)
streak(((0.30, 0.02), (0.42, 0.30), (0.60, 0.36)), 0.05, 2)
streak(((-0.70, -0.22), (-0.42, 0.0 - 0.02)), 0.13, 2)
streak(((-0.62, -0.38), (-0.22, -0.10)), 0.2, 2)
streak(((0.18, 0.38), (0.36, 0.58)), 0.14, 2)
for f in bm.faces:
    f.normal_update()
    if f.normal.z < 0:
        f.normal_flip()
me = bpy.data.meshes.new('ice_lake')
bm.to_mesh(me)
bm.free()
for m in (m_ice, m_ice_light, m_block):
    me.materials.append(m)
link(bpy.data.objects.new('ice_lake', me))

# Low uneven bank of snow around it (no collision).
bm = bmesh.new()
prev = None
for out, z in ((-0.1, 0.0), (0.08, 0.13), (0.26, 0.1), (0.5, 0.0)):
    row = []
    for i in range(N):
        a = i / N * 2 * math.pi
        w = 1 + 0.3 * math.sin(a * 3 + 1) + 0.2 * math.sin(a * 7)
        p = lake(1.0, a)
        row.append(bm.verts.new(p + Vector((math.cos(a), math.sin(a), 0)) * (out * (w if out > 0.1 else 1)) + Vector((0, 0, z * w))))
    if prev:
        for i in range(N):
            j = (i + 1) % N
            f = bm.faces.new((prev[i], row[i], row[j], prev[j]))
            f.smooth = True
    prev = row
me = bpy.data.meshes.new('lake_rim')
bm.to_mesh(me)
bm.free()
me.materials.append(m_block)
link(bpy.data.objects.new('lake_rim', me))

# ---------------------------------------------------------------- snowman with a shovel
bm = bmesh.new()
S = SNOWMAN_AT
MI = {'snow': 0, 'coal': 1, 'carrot': 2, 'stick': 3, 'scarf': 4, 'handle': 5, 'blade': 6, 'cover': 7}


def sphere(center, r, mi, subdiv=2, sz=1.0):
    res = bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=r)
    for v in res['verts']:
        v.co.z *= sz
        v.co += center
    for f in {f for v in res['verts'] for f in v.link_faces}:
        f.material_index = mi


def cone(a, b, r0, r1, mi, segs=6):
    d = b - a
    res = bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r0, radius2=r1, depth=d.length)
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    for v in res['verts']:
        v.co = (a + b) / 2 + q @ v.co
    for f in {f for v in res['verts'] for f in v.link_faces}:
        f.material_index = mi


sphere(S + Vector((0, 0, 0.38)), 0.46, MI['snow'], sz=0.92)
sphere(S + Vector((0, 0, 0.95)), 0.33, MI['snow'])
sphere(S + Vector((0, 0, 1.4)), 0.24, MI['snow'])
for x in (-0.085, 0.085):  # eyes
    sphere(S + Vector((x, -0.21, 1.46)), 0.035, MI['coal'], 1)
for i in range(5):  # smile
    t = (i - 2) / 2
    sphere(S + Vector((t * 0.1, -0.215, 1.33 - 0.03 * (1 - t * t))), 0.022, MI['coal'], 1)
for z in (1.06, 0.92, 0.6):  # buttons
    sphere(S + Vector((0, -0.33 if z > 0.8 else -0.45, z)), 0.04, MI['coal'], 1)
cone(S + Vector((0, -0.22, 1.4)), S + Vector((0, -0.48, 1.38)), 0.045, 0.0, MI['carrot'])
# scarf: a ring at the neck + a hanging end
res = bmesh.ops.create_cone(bm, cap_ends=False, segments=10, radius1=0.27, radius2=0.25, depth=0.1)
for v in res['verts']:
    v.co += S + Vector((0, 0, 1.2))
for f in {f for v in res['verts'] for f in v.link_faces}:
    f.material_index = MI['scarf']
cone(S + Vector((0.12, -0.22, 1.18)), S + Vector((0.16, -0.3, 0.92)), 0.06, 0.05, MI['scarf'], 4)
# stick arms
cone(S + Vector((-0.28, 0, 1.0)), S + Vector((-0.72, -0.05, 1.32)), 0.025, 0.015, MI['stick'], 5)
cone(S + Vector((-0.6, -0.04, 1.22)), S + Vector((-0.7, -0.08, 1.45)), 0.015, 0.008, MI['stick'], 4)
cone(S + Vector((0.28, 0, 1.0)), S + Vector((0.66, -0.12, 0.84)), 0.025, 0.015, MI['stick'], 5)
# shovel stuck in a small snow heap on its right, leaning on it
heap = S + Vector((0.95, -0.25, 0))
sphere(heap, 0.42, MI['cover'], 2, sz=0.55)
blade_c = heap + Vector((0, 0, 0.28))
res = bmesh.ops.create_cube(bm, size=1.0)
for v in res['verts']:
    v.co = Vector((v.co.x * 0.3, v.co.y * 0.03, v.co.z * 0.36))
    v.co.rotate(Euler((0.25, 0, 0.35)))
    v.co += blade_c
for f in {f for v in res['verts'] for f in v.link_faces}:
    f.material_index = MI['blade']
top = blade_c + Vector((-0.12, 0.1, 1.0))
cone(blade_c + Vector((0, 0, 0.15)), top, 0.025, 0.025, MI['handle'], 6)
res = bmesh.ops.create_cube(bm, size=1.0)  # D grip
for v in res['verts']:
    v.co = Vector((v.co.x * 0.16, v.co.y * 0.04, v.co.z * 0.05)) + top + Vector((0, 0, 0.03))
for f in {f for v in res['verts'] for f in v.link_faces}:
    f.material_index = MI['handle']
add_lump(bm, S, 0.62, 0.1, 2, 11, mat_index=MI['cover'], cut=0.0)
for f in bm.faces:
    f.smooth = False
me = bpy.data.meshes.new('snowman')
bm.to_mesh(me)
bm.free()
for name in ('Map_Snow', 'Map_MetalDark', 'Map_Orange', 'Map_Trunk', 'Map_Scarf', 'Map_Wood', 'Map_Metal', 'Map_SnowBlock'):
    me.materials.append(bpy.data.materials[name])
link(bpy.data.objects.new('snowman', me))


# ---------------------------------------------------------------- collision
def col_box(name, center, sx, sy, h=1.4):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * h))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.location = (center.x, center.y, h / 2)
    o.display_type = 'WIRE'
    o.hide_render = True
    return link(o, 'collision')


col_box('col_box_igloo', IGLOO_AT + Vector((0, -0.45, 0)), 3.2, 4.1)
col_box('col_box_snowman', SNOWMAN_AT + Vector((0.4, -0.1, 0)), 1.9, 1.1)

map_meshes = [o for o in bpy.data.collections['map'].objects if o.type == 'MESH']
result = {
    'mounds': len(groups),
    'tris': sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in map_meshes),
    'materials': sorted({m.name for o in map_meshes for m in o.data.materials if m}),
}
print('SNOW', result)

if bpy.app.background:
    import os

    here = os.path.dirname(os.path.abspath(__file__))
    for o in [o for o in bpy.data.objects if not o.users_collection]:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.context.preferences.filepaths.save_version = 0  # no .blend1
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(here, 'snow_base.blend'))
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(here, 'snow_base.glb'),
        export_format='GLB',
        use_visible=True,
        export_yup=True,
        export_extras=True,
        export_apply=True,
        export_animations=True,
        export_cameras=False,
        export_lights=False,
    )
