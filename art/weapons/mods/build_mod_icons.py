"""Builds the weapon-mod icon models and renders them (agents/MODELS.md "Mod icons").

Run headless:
  blender -b --factory-startup --python art/weapons/mods/build_mod_icons.py -- <out_dir> <blend_out>
Each model lives in its own collection `mod_<id>`; one PNG per mod (256 px, transparent).
"""
import math
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = argv[0] if argv else "//icons"
BLEND_OUT = argv[1] if len(argv) > 1 else ""

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


# ---------------------------------------------------------------- materials
def mat(name, rgb, metal=0.0, rough=0.5, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    return m


# Same palette as weapons.blend, a bit lighter so the icons read on the dark UI.
METAL = mat("Mod_Metal", (0.06, 0.065, 0.08), 0.75, 0.35)
METAL_L = mat("Mod_MetalLight", (0.2, 0.22, 0.26), 0.85, 0.3)
POLY = mat("Mod_Polymer", (0.035, 0.037, 0.045), 0.0, 0.6)
BRASS = mat("Mod_Brass", (0.75, 0.48, 0.1), 0.95, 0.28)
COPPER = mat("Mod_Copper", (0.7, 0.25, 0.08), 0.9, 0.3)
STEEL = mat("Mod_Steel", (0.7, 0.73, 0.78), 1.0, 0.18)
TAN = mat("Mod_Tan", (0.494, 0.384, 0.205), 0.0, 0.7)
# Glows stay saturated: low strength, the Standard view transform clips anything brighter to white.
RED_GLOW = mat("Mod_RedGlow", (1, 0.04, 0.02), 0, 0.4, (1, 0.03, 0.02), 1.3)
CYAN_GLOW = mat("Mod_CyanGlow", (0.05, 0.7, 1), 0, 0.4, (0.03, 0.6, 1), 1.2)
GOLD_GLOW = mat("Mod_GoldGlow", (1, 0.62, 0.05), 0, 0.4, (1, 0.55, 0.03), 1.2)
ORANGE_GLOW = mat("Mod_OrangeGlow", (1, 0.16, 0.01), 0, 0.4, (1, 0.12, 0.0), 0.9)
GREEN_GLOW = mat("Mod_GreenGlow", (0.15, 1, 0.2), 0, 0.4, (0.1, 0.9, 0.15), 1.1)
SHELL_RED = mat("Mod_ShellRed", (0.62, 0.04, 0.04), 0.0, 0.45)
LEAD = mat("Mod_Lead", (0.3, 0.31, 0.33), 0.6, 0.45)
LENS = mat("Mod_Lens", (0.6, 0.02, 0.02), 0.2, 0.05, (1, 0.05, 0.03), 1.5)


# ---------------------------------------------------------------- helpers
current = None


def coll(name):
    global current
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    current = c
    return c


def link(obj, material):
    for c in obj.users_collection:
        c.objects.unlink(obj)
    current.objects.link(obj)
    obj.data.materials.clear()
    obj.data.materials.append(material)
    for p in obj.data.polygons:
        p.use_smooth = False
    return obj


def box(name, size, loc, material, rot=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        mod = o.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
    return link(o, material)


def cyl(name, r, depth, loc, material, rot=(0, 0, 0), verts=24, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=verts, radius=r, depth=depth, location=loc, rotation=rot
        )
    else:
        bpy.ops.mesh.primitive_cone_add(
            vertices=verts, radius1=r, radius2=r2, depth=depth, location=loc, rotation=rot
        )
    o = bpy.context.object
    o.name = name
    link(o, material)
    for p in o.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    return o


def torus(name, R, r, loc, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=R, minor_radius=r, location=loc, rotation=rot, major_segments=40,
        minor_segments=10,
    )
    o = bpy.context.object
    o.name = name
    link(o, material)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def ico(name, r, loc, material, sub=1):
    bpy.ops.mesh.primitive_ico_sphere_add(radius=r, location=loc, subdivisions=sub)
    o = bpy.context.object
    o.name = name
    return link(o, material)


def cartridge(prefix, loc, scale=1.0, rot=(0, 0, 0), tip=COPPER):
    """Rifle round standing on +Z: brass case, neck, bullet."""
    x, y, z = loc
    s = scale
    parts = [
        cyl(prefix + "_case", 0.12 * s, 0.6 * s, (0, 0, 0.3 * s), BRASS),
        cyl(prefix + "_shoulder", 0.12 * s, 0.1 * s, (0, 0, 0.65 * s), BRASS, r2=0.07 * s),
        cyl(prefix + "_neck", 0.07 * s, 0.1 * s, (0, 0, 0.75 * s), BRASS),
        cyl(prefix + "_bullet", 0.07 * s, 0.3 * s, (0, 0, 0.95 * s), tip, r2=0.01 * s),
        cyl(prefix + "_rim", 0.125 * s, 0.04 * s, (0, 0, 0.02 * s), BRASS),
    ]
    root = bpy.data.objects.new(prefix, None)
    current.objects.link(root)
    for p in parts:
        p.parent = root
    root.location = (x, y, z)
    root.rotation_euler = rot
    return root


def magazine(prefix, loc, curve=0.22, length=1.6, rounds=True, material=METAL):
    """Curved box magazine (AR style), feed lips on top, standing along -Z."""
    segs = 6
    for i in range(segs):
        t = i / (segs - 1)
        a = curve * t
        z = -t * length
        y = -math.sin(a) * length * 0.35 * t
        box(f"{prefix}_body{i}", (0.3, 0.72, length / segs + 0.04), (loc[0], loc[1] + y, loc[2] + z),
            material, rot=(-a, 0, 0), bevel=0.02)
    box(prefix + "_base", (0.32, 0.7, 0.08),
        (loc[0], loc[1] - math.sin(curve) * length * 0.35, loc[2] - length - 0.06), POLY,
        rot=(-curve, 0, 0), bevel=0.02)
    if rounds:
        cartridge(prefix + "_r", (loc[0], loc[1] + 0.05, loc[2] + 0.12), 0.45, rot=(math.pi / 2, 0, 0))


# ---------------------------------------------------------------- models
def m_ext_mag():
    coll("mod_rifle_ext_mag")
    magazine("ext", (0, 0, 0.9), curve=0.25, length=2.0)
    box("ext_band", (0.3, 0.66, 0.1), (0, -0.02, 0.35), GREEN_GLOW, bevel=0.01)
    box("ext_plus_h", (0.04, 0.34, 0.09), (0.18, -0.1, -0.3), GREEN_GLOW)
    box("ext_plus_v", (0.04, 0.09, 0.34), (0.18, -0.1, -0.3), GREEN_GLOW)


def m_laser():
    coll("mod_rifle_laser")
    box("laser_body", (0.5, 1.0, 0.4), (0, 0, 0), POLY, bevel=0.05)
    box("laser_rail", (0.6, 1.1, 0.1), (0, 0, 0.26), METAL_L, bevel=0.02)
    cyl("laser_lens_ring", 0.15, 0.08, (0, -0.52, 0.02), METAL_L, rot=(math.pi / 2, 0, 0))
    cyl("laser_lens", 0.11, 0.05, (0, -0.56, 0.02), LENS, rot=(math.pi / 2, 0, 0))
    cyl("laser_beam", 0.045, 1.3, (0, -1.25, 0.02), RED_GLOW, rot=(math.pi / 2, 0, 0), verts=12)
    ico("laser_dot", 0.13, (0, -1.9, 0.02), RED_GLOW, sub=2)
    box("laser_btn", (0.16, 0.2, 0.08), (0.0, 0.25, -0.22), RED_GLOW, bevel=0.02)


def m_heavy_ammo():
    coll("mod_rifle_heavy_ammo")
    cartridge("heavy_a", (0, 0, -0.9), 1.6)
    cartridge("heavy_b", (0.42, 0.25, -0.9), 1.25)
    cartridge("heavy_c", (-0.4, 0.3, -0.9), 1.25)


def m_fast_reload():
    coll("mod_rifle_fast_reload")
    magazine("fast", (0, 0, 0.8), curve=0.2, length=1.6)
    for i in range(3):
        y = 0.7 + i * 0.32
        box(f"fast_chev{i}a", (0.06, 0.32, 0.08), (0.05, y, -0.05 + 0.1), CYAN_GLOW, rot=(0.7, 0, 0))
        box(f"fast_chev{i}b", (0.06, 0.32, 0.08), (0.05, y, -0.05 - 0.1), CYAN_GLOW, rot=(-0.7, 0, 0))


def m_piercing():
    coll("mod_rifle_piercing")
    box("pierce_plate", (0.16, 1.2, 1.4), (0, 0, 0), METAL_L, bevel=0.04)
    box("pierce_plate_edge", (0.2, 0.18, 1.45), (0, 0.6, 0), METAL, bevel=0.02)
    cyl("pierce_case", 0.1, 0.9, (0, -0.95, 0), BRASS, rot=(math.pi / 2, 0, 0))
    cyl("pierce_core", 0.1, 0.5, (0, -0.25, 0), STEEL, rot=(math.pi / 2, 0, 0))
    cyl("pierce_tip", 0.1, 0.7, (0, 0.35, 0), STEEL, rot=(-math.pi / 2, 0, 0), r2=0.0)
    for i, a in enumerate((0, 1.3, 2.6, 3.9, 5.2)):
        box(f"pierce_crack{i}", (0.18, 0.04, 0.32),
            (0.0, math.cos(a) * 0.22, math.sin(a) * 0.22), GOLD_GLOW, rot=(a, 0, 0))


def m_light_trigger():
    coll("mod_rifle_light_trigger")
    box("trig_frame", (0.3, 1.9, 0.3), (0, 0, 0.5), POLY, bevel=0.05)
    torus("trig_guard", 0.55, 0.07, (0, -0.05, -0.05), METAL_L, rot=(0, math.pi / 2, 0))
    # Curved trigger blade: slanted segments hanging from the frame.
    for i in range(9):
        a = 0.16 * i
        box(f"trig_blade{i}", (0.14, 0.12, 0.1),
            (0, 0.1 - 0.012 * i * i, 0.33 - i * 0.07), BRASS, rot=(a, 0, 0))
    # Speed lines behind the blade (light pull).
    for i, z in enumerate((0.15, -0.05, -0.25)):
        box(f"trig_line{i}", (0.05, 0.36 - i * 0.06, 0.05), (0.06, 0.55 + i * 0.05, z), GOLD_GLOW)


def m_drum():
    coll("mod_rifle_drum")
    cyl("drum_body", 0.85, 0.55, (0, 0, -0.3), METAL, rot=(0, math.pi / 2, 0), verts=32)
    cyl("drum_cap", 0.6, 0.6, (0, 0, -0.3), METAL_L, rot=(0, math.pi / 2, 0), verts=32)
    cyl("drum_hub", 0.18, 0.7, (0, 0, -0.3), BRASS, rot=(0, math.pi / 2, 0), verts=16)
    for i in range(8):
        a = i * math.pi / 4
        box(f"drum_rib{i}", (0.6, 0.1, 0.1), (0, math.cos(a) * 0.86, -0.3 + math.sin(a) * 0.86),
            POLY, rot=(a, 0, 0))
    box("drum_feed", (0.3, 0.5, 0.7), (0, 0.15, 0.6), METAL, bevel=0.03)
    cartridge("drum_r", (0, 0.2, 0.95), 0.42, rot=(math.pi / 2, 0, 0))


def m_marked():
    coll("mod_rifle_marked")
    torus("mark_ring", 0.9, 0.06, (0, 0, 0), RED_GLOW, rot=(0, math.pi / 2, 0))
    torus("mark_ring2", 0.45, 0.04, (0, 0, 0), RED_GLOW, rot=(0, math.pi / 2, 0))
    for i in range(4):
        a = i * math.pi / 2
        box(f"mark_tick{i}", (0.08, 0.08, 0.5),
            (0, math.cos(a) * 1.05, math.sin(a) * 1.05), METAL_L, rot=(a + math.pi / 2, 0, 0), bevel=0.02)
    ico("mark_dot", 0.12, (0, 0, 0), RED_GLOW, sub=2)
    # Three stacked bars: "+10% per hit".
    for i in range(3):
        box(f"mark_bar{i}", (0.08, 0.14, 0.18 + i * 0.12), (0.05, 1.2 + i * 0.2, -0.95 + i * 0.06),
            GOLD_GLOW, bevel=0.01)


def m_crit():
    coll("mod_rifle_crit")
    # Star burst behind, big round in front.
    ico("crit_core", 0.32, (-0.2, 0.25, 0.75), GOLD_GLOW, sub=0)
    for i in range(8):
        a = i * math.pi / 4
        L = 0.7 if i % 2 == 0 else 0.4
        box(f"crit_ray{i}", (0.06, 0.09, L), (-0.2, 0.25 + math.sin(a) * (0.3 + L / 2),
            0.75 + math.cos(a) * (0.3 + L / 2)), GOLD_GLOW, rot=(-a, 0, 0))
    cartridge("crit_r", (0.2, -0.1, -1.0), 1.55, rot=(0.25, 0, 0), tip=RED_GLOW)


def m_overload():
    coll("mod_rifle_overload")
    cartridge("over_r", (0, 0, -1.0), 1.5, tip=ORANGE_GLOW)
    ico("over_glow", 0.32, (0, 0, 0.55), ORANGE_GLOW, sub=1)
    # Lightning bolt: zig-zag of slanted boxes.
    pts = [(-0.75, 1.0), (-0.45, 0.35), (-0.7, 0.3), (-0.35, -0.5)]
    for i in range(len(pts) - 1):
        (y0, z0), (y1, z1) = pts[i], pts[i + 1]
        mid = ((y0 + y1) / 2, (z0 + z1) / 2)
        L = math.hypot(y1 - y0, z1 - z0)
        a = math.atan2(y1 - y0, z1 - z0)
        box(f"over_bolt{i}", (0.06, 0.13, L + 0.06), (0.1, mid[0] - 0.05, mid[1]), GOLD_GLOW, rot=(-a, 0, 0))
    for i, a in enumerate((0.5, 2.1, 3.7, 5.3)):
        box(f"over_spark{i}", (0.04, 0.05, 0.3), (0, math.sin(a) * 0.65, 0.55 + math.cos(a) * 0.65),
            ORANGE_GLOW, rot=(-a, 0, 0))


def shell(prefix, loc, scale=1.0, rot=(0, 0, 0), body=None):
    """Shotgun shell standing on +Z: brass head, red plastic body, crimped top."""
    s = scale
    parts = [
        cyl(prefix + "_head", 0.2 * s, 0.25 * s, (0, 0, 0.125 * s), BRASS),
        cyl(prefix + "_rim", 0.215 * s, 0.04 * s, (0, 0, 0.02 * s), BRASS),
        cyl(prefix + "_body", 0.185 * s, 0.75 * s, (0, 0, 0.62 * s), body or SHELL_RED),
        cyl(prefix + "_crimp", 0.185 * s, 0.08 * s, (0, 0, 1.03 * s), body or SHELL_RED, r2=0.12 * s),
    ]
    root = bpy.data.objects.new(prefix, None)
    current.objects.link(root)
    for p in parts:
        p.parent = root
    root.location = loc
    root.rotation_euler = rot
    return root


def flame(prefix, loc, h=1.0, r=0.35):
    """Stylized flame: an orange cone with a gold core."""
    x, y, z = loc
    cyl(prefix + "_out", r, h, (x, y, z + h / 2), ORANGE_GLOW, r2=0.0, verts=8)
    cyl(prefix + "_in", r * 0.55, h * 0.7, (x, y, z + h * 0.35), GOLD_GLOW, r2=0.0, verts=8)


def m_sg_ext_tube():
    coll("mod_shotgun_ext_tube")
    cyl("tube_body", 0.2, 2.4, (0, 0, 0), METAL, rot=(math.pi / 2, 0, 0))
    cyl("tube_cap", 0.23, 0.2, (0, -1.25, 0), METAL_L, rot=(math.pi / 2, 0, 0))
    for i in range(3):
        shell(f"tube_s{i}", (0.0, 0.5 + i * 0.05, 0.25 + i * 0.0), 0.75, rot=(0, 0, 0))
        root = bpy.data.objects[f"tube_s{i}"]
        root.location = (0.55 + i * 0.45, 0.5, -0.75)
    box("tube_plus_h", (0.04, 0.4, 0.1), (0.3, -0.5, 0.42), GREEN_GLOW)
    box("tube_plus_v", (0.04, 0.1, 0.4), (0.3, -0.5, 0.42), GREEN_GLOW)


def m_sg_choke():
    coll("mod_shotgun_choke")
    cyl("choke_barrel", 0.22, 1.6, (0, 0.4, 0), METAL, rot=(math.pi / 2, 0, 0))
    cyl("choke_tip", 0.22, 0.45, (0, -0.62, 0), METAL_L, rot=(math.pi / 2, 0, 0), r2=0.14)
    for i, a in enumerate((-0.35, 0.0, 0.35)):
        box(f"choke_line{i}", (0.05, 1.0, 0.05), (0, -1.4, a * 0.55), CYAN_GLOW, rot=(a * 0.5, 0, 0))
    ico("choke_dot", 0.1, (0, -2.0, 0), CYAN_GLOW, sub=2)


def m_sg_buckshot():
    coll("mod_shotgun_buckshot")
    shell("buck", (0, 0, -1.0), 1.5, rot=(0.25, 0, 0))
    for i, (x, y, z) in enumerate(((0.4, -0.6, 0.55), (0.1, -0.85, 0.3), (0.45, -0.95, 0.05),
                                   (0.0, -0.55, 0.8), (0.3, -1.15, 0.45))):
        ico(f"buck_p{i}", 0.13, (x, y, z), LEAD, sub=2)


def m_sg_double_load():
    coll("mod_shotgun_double_load")
    shell("dl_a", (0, -0.22, -0.8), 1.2)
    shell("dl_b", (0, 0.22, -0.8), 1.2)
    for i in range(2):
        z = 0.75 + i * 0.3
        box(f"dl_chev{i}a", (0.06, 0.35, 0.08), (0.1, -0.12, z), CYAN_GLOW, rot=(0.0, 0, 0.0))
        box(f"dl_chev{i}l", (0.06, 0.08, 0.3), (0.1, -0.24, z - 0.1), CYAN_GLOW, rot=(0.7, 0, 0))
        box(f"dl_chev{i}r", (0.06, 0.08, 0.3), (0.1, 0.0, z - 0.1), CYAN_GLOW, rot=(-0.7, 0, 0))


def m_sg_flaming():
    coll("mod_shotgun_flaming")
    shell("flm", (0, 0, -1.0), 1.4)
    flame("flm_f1", (0, 0, 0.45), 1.0, 0.32)
    flame("flm_f2", (0, -0.25, 0.4), 0.7, 0.22)
    flame("flm_f3", (0, 0.25, 0.4), 0.6, 0.2)


def m_sg_kick():
    coll("mod_shotgun_kick")
    shell("kick", (0, 0.7, 0), 1.2, rot=(math.pi / 2, 0, 0))
    for i in range(3):
        torus(f"kick_wave{i}", 0.35 + i * 0.25, 0.05, (0, -0.25 - i * 0.35, 0), ORANGE_GLOW,
              rot=(math.pi / 2, 0, 0))
    for i, z in enumerate((-0.45, 0.0, 0.45)):
        box(f"kick_line{i}", (0.05, 0.6, 0.05), (0, 1.9, z), METAL_L)


def m_sg_extra_charge():
    coll("mod_shotgun_extra_charge")
    shell("xc", (0, 0.5, -0.9), 1.2, rot=(0.3, 0, 0))
    for i in range(7):
        a = (i - 3) * 0.28
        ico(f"xc_p{i}", 0.13, (math.sin(a) * 1.0, -0.4 - math.cos(a) * 0.9, 0.5), LEAD, sub=2)
    box("xc_plus_h", (0.04, 0.4, 0.1), (0.25, 0.9, 0.75), GREEN_GLOW)
    box("xc_plus_v", (0.04, 0.1, 0.4), (0.25, 0.9, 0.75), GREEN_GLOW)


def m_sg_wildfire():
    coll("mod_shotgun_wildfire")
    flame("wf_a", (0, 0, -0.6), 1.6, 0.45)
    flame("wf_b", (0, -0.75, -0.6), 1.1, 0.35)
    flame("wf_c", (0, 0.75, -0.6), 1.0, 0.33)
    flame("wf_d", (0.4, -0.35, -0.6), 0.7, 0.25)
    flame("wf_e", (0.4, 0.4, -0.6), 0.65, 0.22)
    cyl("wf_ground", 1.3, 0.08, (0, 0, -0.64), METAL, verts=24)


def m_sg_explosive():
    coll("mod_shotgun_explosive")
    shell("exs", (0, 0.35, -1.0), 1.3, rot=(0.2, 0, 0))
    box("exs_band", (0.5, 0.5, 0.12), (0, 0.45, -0.15), GOLD_GLOW)
    ico("exs_boom", 0.45, (0, -0.55, 0.7), ORANGE_GLOW, sub=0)
    for i in range(8):
        a = i * math.pi / 4
        box(f"exs_ray{i}", (0.07, 0.1, 0.55), (0, -0.55 + math.sin(a) * 0.65, 0.7 + math.cos(a) * 0.65),
            GOLD_GLOW, rot=(-a, 0, 0))


def m_sg_dragon():
    coll("mod_shotgun_dragon")
    shell("drg", (0, 1.0, 0), 1.1, rot=(math.pi / 2, 0, 0))
    # Cone of fire forward (-Y) from the shell's mouth.
    cyl("drg_cone", 0.85, 2.0, (0, -1.1, 0), ORANGE_GLOW, rot=(-math.pi / 2, 0, 0), r2=0.12, verts=10)
    cyl("drg_core", 0.45, 1.6, (0, -0.85, 0), GOLD_GLOW, rot=(-math.pi / 2, 0, 0), r2=0.08, verts=10)
    for i, (y, z) in enumerate(((-2.2, 0.6), (-2.3, -0.5), (-1.7, 0.9))):
        ico(f"drg_spark{i}", 0.12, (0.1, y, z), GOLD_GLOW, sub=1)


def smg_round(prefix, loc, scale=1.0, rot=(0, 0, 0), tip=COPPER):
    """Short pistol-caliber round (SMG): squat brass case, round-nose bullet."""
    s = scale
    parts = [
        cyl(prefix + "_case", 0.13 * s, 0.4 * s, (0, 0, 0.2 * s), BRASS),
        cyl(prefix + "_rim", 0.135 * s, 0.04 * s, (0, 0, 0.02 * s), BRASS),
        cyl(prefix + "_bullet", 0.12 * s, 0.18 * s, (0, 0, 0.49 * s), tip),
        ico(prefix + "_nose", 0.12 * s, (0, 0, 0.58 * s), tip, sub=2),
    ]
    root = bpy.data.objects.new(prefix, None)
    current.objects.link(root)
    for p in parts:
        p.parent = root
    root.location = loc
    root.rotation_euler = rot
    return root


def stick_mag(prefix, loc, length=1.6, material=METAL):
    """Straight stick magazine (SMG), standing along -Z."""
    x, y, z = loc
    box(prefix + "_body", (0.26, 0.5, length), (x, y, z - length / 2), material, bevel=0.03)
    box(prefix + "_base", (0.3, 0.56, 0.08), (x, y, z - length - 0.04), POLY, bevel=0.02)
    smg_round(prefix + "_r", (x, y + 0.04, z + 0.08), 0.5, rot=(math.pi / 2, 0, 0))


def bolt(prefix, pts, x=0.1, thick=0.12, material=None):
    """Zig-zag lightning bolt through (y, z) points."""
    for i in range(len(pts) - 1):
        (y0, z0), (y1, z1) = pts[i], pts[i + 1]
        L = math.hypot(y1 - y0, z1 - z0)
        a = math.atan2(y1 - y0, z1 - z0)
        box(f"{prefix}{i}", (0.06, thick, L + 0.06), (x, (y0 + y1) / 2, (z0 + z1) / 2),
            material or CYAN_GLOW, rot=(-a, 0, 0))


def m_smg_ext_mag():
    coll("mod_smg_ext_mag")
    stick_mag("sext", (0, 0, 1.1), 2.3)
    box("sext_band", (0.3, 0.54, 0.1), (0, 0, 0.2), GREEN_GLOW, bevel=0.01)
    box("sext_plus_h", (0.04, 0.34, 0.09), (0.18, -0.55, -0.4), GREEN_GLOW)
    box("sext_plus_v", (0.04, 0.09, 0.34), (0.18, -0.55, -0.4), GREEN_GLOW)


def m_smg_grip():
    coll("mod_smg_grip")
    box("grip_rail", (0.36, 1.8, 0.18), (0, 0, 0.75), METAL_L, bevel=0.03)
    for i in range(6):
        box(f"grip_tooth{i}", (0.38, 0.12, 0.08), (0, -0.75 + i * 0.3, 0.88), METAL)
    cyl("grip_post", 0.25, 1.4, (0, 0, -0.05), POLY, r2=0.3)
    for i in range(4):
        torus(f"grip_ring{i}", 0.27, 0.04, (0, 0, 0.35 - i * 0.3), METAL_L)
    cyl("grip_cap", 0.32, 0.12, (0, 0, -0.8), METAL)


def m_smg_hollow_points():
    coll("mod_smg_hollow_points")
    smg_round("hp_a", (0, 0, -0.8), 2.4)
    torus("hp_hole", 0.13, 0.05, (0, 0, 0.7), RED_GLOW)
    smg_round("hp_b", (0.45, 0.45, -0.8), 1.6)
    smg_round("hp_c", (-0.45, 0.5, -0.8), 1.6)


def m_smg_quick_hands():
    coll("mod_smg_quick_hands")
    stick_mag("qh", (0, 0.2, 0.75), 1.6)
    for i in range(3):
        y = -0.45 - i * 0.32
        box(f"qh_chev{i}a", (0.06, 0.32, 0.08), (0.05, y, 0.05), CYAN_GLOW, rot=(-0.7, 0, 0))
        box(f"qh_chev{i}b", (0.06, 0.32, 0.08), (0.05, y, -0.15), CYAN_GLOW, rot=(0.7, 0, 0))


def m_smg_ricochet():
    coll("mod_smg_ricochet")
    box("ric_wall", (0.5, 0.2, 1.8), (0, 0.9, 0), METAL_L, bevel=0.04)
    smg_round("ric_r", (0, -0.9, -0.55), 1.2, rot=(-0.9, 0, 0))
    pts = [(-0.55, -0.15), (0.75, 0.25), (-0.4, 0.95)]
    for i in range(len(pts) - 1):
        (y0, z0), (y1, z1) = pts[i], pts[i + 1]
        L = math.hypot(y1 - y0, z1 - z0)
        a = math.atan2(y1 - y0, z1 - z0)
        box(f"ric_path{i}", (0.05, 0.07, L), (0.1, (y0 + y1) / 2, (z0 + z1) / 2), GOLD_GLOW, rot=(-a, 0, 0))
    ico("ric_spark", 0.14, (0.1, 0.75, 0.25), GOLD_GLOW, sub=0)


def m_smg_turbo():
    coll("mod_smg_turbo")
    box("turbo_frame", (0.3, 1.6, 0.3), (0, 0.2, 0.5), POLY, bevel=0.05)
    torus("turbo_guard", 0.5, 0.07, (0, 0.1, -0.05), METAL_L, rot=(0, math.pi / 2, 0))
    for i in range(8):
        box(f"turbo_blade{i}", (0.14, 0.12, 0.1), (0, 0.2 - 0.012 * i * i, 0.33 - i * 0.07), BRASS,
            rot=(0.16 * i, 0, 0))
    for i in range(3):
        ico(f"turbo_b{i}", 0.12, (0.0, -0.9 - i * 0.45, 0.45), COPPER, sub=2)
        box(f"turbo_trail{i}", (0.04, 0.3, 0.05), (0.0, -0.7 - i * 0.45, 0.45), ORANGE_GLOW)


def m_smg_drum():
    coll("mod_smg_drum")
    cyl("sdrum_body", 0.8, 0.5, (0, 0, -0.35), METAL, rot=(0, math.pi / 2, 0), verts=32)
    cyl("sdrum_cap", 0.55, 0.56, (0, 0, -0.35), METAL_L, rot=(0, math.pi / 2, 0), verts=32)
    cyl("sdrum_hub", 0.16, 0.62, (0, 0, -0.35), BRASS, rot=(0, math.pi / 2, 0), verts=16)
    box("sdrum_feed", (0.26, 0.42, 0.8), (0, 0.0, 0.6), METAL, bevel=0.03)
    smg_round("sdrum_r", (0, 0.05, 1.0), 0.5, rot=(math.pi / 2, 0, 0))


def m_smg_frenzy():
    coll("mod_smg_frenzy")
    # Skull-ish kill mark with rising bars (more kills, more speed).
    ico("fr_skull", 0.5, (0, -0.55, 0.35), STEEL, sub=2)
    box("fr_eye_l", (0.1, 0.14, 0.14), (0.42, -0.72, 0.42), RED_GLOW)
    box("fr_eye_r", (0.1, 0.14, 0.14), (0.42, -0.38, 0.42), RED_GLOW)
    for i in range(4):
        h = 0.4 + i * 0.35
        box(f"fr_bar{i}", (0.18, 0.22, h), (0, 0.25 + i * 0.32, -0.8 + h / 2),
            ORANGE_GLOW if i < 3 else RED_GLOW, bevel=0.02)


def m_smg_shock():
    coll("mod_smg_shock")
    smg_round("sh_r", (0, 0.35, -1.0), 2.0, tip=CYAN_GLOW)
    bolt("sh_bolt", [(-0.9, 1.0), (-0.45, 0.35), (-0.75, 0.25), (-0.3, -0.55)])
    for i, a in enumerate((0.6, 2.2, 3.9, 5.4)):
        box(f"sh_spark{i}", (0.04, 0.05, 0.3), (0, 0.35 + math.sin(a) * 0.6, 0.3 + math.cos(a) * 0.6),
            CYAN_GLOW, rot=(-a, 0, 0))


def m_smg_storm():
    coll("mod_smg_storm")
    for i in range(9):
        a = i * 0.7
        r = 0.25 + i * 0.09
        smg_round(f"st_r{i}", (math.sin(a) * r * 0.4, math.cos(a) * r, -0.9 + i * 0.2), 0.6,
                  rot=(math.cos(a) * 0.8, 0, math.sin(a)))
    bolt("st_bolt", [(-0.95, 1.1), (-0.6, 0.55), (-0.85, 0.45), (-0.5, -0.1)], material=GOLD_GLOW)
    torus("st_ring", 0.9, 0.04, (0, 0, 0), ORANGE_GLOW, rot=(0.3, 0, 0))


def sniper_round(prefix, loc, scale=1.0, rot=(0, 0, 0), tip=COPPER):
    """Long rifle round (sniper): tall case, long pointed bullet."""
    return cartridge(prefix, loc, scale, rot, tip)


def m_sn_ext_mag():
    coll("mod_sniper_ext_mag")
    box("snm_body", (0.32, 0.9, 1.3), (0, 0, 0), METAL, bevel=0.04)
    box("snm_base", (0.36, 0.96, 0.1), (0, 0, -0.7), POLY, bevel=0.02)
    for i in range(3):
        sniper_round(f"snm_r{i}", (0, -0.25 + i * 0.25, 0.65), 0.55, rot=(math.pi / 2, 0, 0))
    box("snm_band", (0.36, 0.94, 0.1), (0, 0, 0.25), GREEN_GLOW, bevel=0.01)
    box("snm_plus_h", (0.04, 0.34, 0.09), (0.2, -0.7, -0.35), GREEN_GLOW)
    box("snm_plus_v", (0.04, 0.09, 0.34), (0.2, -0.7, -0.35), GREEN_GLOW)


def m_sn_scope():
    coll("mod_sniper_scope")
    cyl("sc_tube", 0.2, 2.2, (0, 0, 0.1), METAL, rot=(math.pi / 2, 0, 0))
    cyl("sc_bell_f", 0.32, 0.5, (0, -1.1, 0.1), METAL, rot=(math.pi / 2, 0, 0), r2=0.2)
    cyl("sc_bell_r", 0.26, 0.4, (0, 1.05, 0.1), METAL, rot=(-math.pi / 2, 0, 0), r2=0.2)
    cyl("sc_lens", 0.28, 0.04, (0, -1.36, 0.1), CYAN_GLOW, rot=(math.pi / 2, 0, 0))
    cyl("sc_turret", 0.12, 0.3, (0, 0, 0.42), METAL_L)
    for i in range(2):
        box(f"sc_ring{i}", (0.3, 0.14, 0.5), (0, -0.5 + i, -0.2), METAL_L, bevel=0.02)


def m_sn_heavy_caliber():
    coll("mod_sniper_heavy_caliber")
    sniper_round("hc_a", (0, 0, -1.1), 2.2)
    sniper_round("hc_b", (0.5, 0.45, -1.1), 1.4)


def m_sn_smooth_bolt():
    coll("mod_sniper_smooth_bolt")
    cyl("sb_body", 0.18, 1.8, (0, 0, 0.1), STEEL, rot=(math.pi / 2, 0, 0))
    box("sb_arm", (0.12, 0.12, 0.7), (0, 0.5, -0.25), STEEL, rot=(0.3, 0, 0))
    ico("sb_knob", 0.18, (0, 0.6, -0.6), POLY, sub=2)
    for i, z in enumerate((0.45, 0.25, 0.05)):
        box(f"sb_line{i}", (0.05, 0.5, 0.05), (0.0, -1.25, z), GOLD_GLOW)


def m_sn_full_pen():
    coll("mod_sniper_full_pen")
    for i in range(3):
        box(f"fp_plate{i}", (0.9, 0.12, 1.1), (0, -0.7 + i * 0.7, 0), METAL_L, bevel=0.03)
    cyl("fp_beam", 0.07, 2.6, (0, 0, 0), GOLD_GLOW, rot=(math.pi / 2, 0, 0))
    cyl("fp_tip", 0.11, 0.4, (0, -1.5, 0), STEEL, rot=(math.pi / 2, 0, 0), r2=0.0)


def m_sn_fast_reload():
    coll("mod_sniper_fast_reload")
    # Stripper clip with 5 rounds.
    box("fr_clip", (0.2, 1.3, 0.12), (0, 0, -0.5), METAL_L, bevel=0.02)
    for i in range(5):
        sniper_round(f"frs_r{i}", (0, -0.5 + i * 0.25, -0.45), 0.9)
    for i in range(3):
        y = -0.4 + i * 0.32
        box(f"frs_chev{i}a", (0.06, 0.32, 0.08), (0.05, y, 0.85), CYAN_GLOW, rot=(0.7, 0, 0))
        box(f"frs_chev{i}b", (0.06, 0.32, 0.08), (0.05, y, 0.65), CYAN_GLOW, rot=(-0.7, 0, 0))


def m_sn_giant_slayer():
    coll("mod_sniper_giant_slayer")
    # A big heart-ish HP block cracked by a round.
    box("gs_bar", (0.3, 2.0, 0.45), (0, 0, 0.5), POLY, bevel=0.05)
    box("gs_fill", (0.32, 1.3, 0.35), (0, 0.3, 0.5), RED_GLOW, bevel=0.03)
    box("gs_cut", (0.33, 0.3, 0.37), (0, -0.5, 0.5), GOLD_GLOW, bevel=0.02)
    sniper_round("gs_r", (0, -0.3, -1.1), 1.4, rot=(0.2, 0, 0))


def m_sn_head_burst():
    coll("mod_sniper_head_burst")
    ico("hb_skull", 0.55, (0, 0, 0.1), STEEL, sub=2)
    box("hb_eye_l", (0.1, 0.16, 0.16), (0.47, -0.2, 0.18), RED_GLOW)
    box("hb_eye_r", (0.1, 0.16, 0.16), (0.47, 0.2, 0.18), RED_GLOW)
    for i in range(8):
        a = i * math.pi / 4
        box(f"hb_ray{i}", (0.07, 0.1, 0.45), (0, math.sin(a) * 0.95, 0.1 + math.cos(a) * 0.95),
            ORANGE_GLOW, rot=(-a, 0, 0))


def m_sn_crit():
    coll("mod_sniper_crit")
    torus("cr_ring", 0.85, 0.06, (0, 0, 0.1), RED_GLOW, rot=(0, math.pi / 2, 0))
    torus("cr_ring2", 0.45, 0.04, (0, 0, 0.1), RED_GLOW, rot=(0, math.pi / 2, 0))
    for i in range(4):
        a = i * math.pi / 2
        box(f"cr_tick{i}", (0.06, 0.08, 0.5), (0, math.sin(a) * 0.85, 0.1 + math.cos(a) * 0.85),
            RED_GLOW, rot=(-a, 0, 0))
    ico("cr_dot", 0.1, (0, 0, 0.1), GOLD_GLOW, sub=1)


def m_sn_railgun():
    coll("mod_sniper_railgun")
    for i in range(2):
        box(f"rg_rail{i}", (0.18, 2.4, 0.14), (0, 0, 0.32 - i * 0.64), METAL_L, bevel=0.03)
    for i in range(5):
        torus(f"rg_coil{i}", 0.42, 0.05, (0, -0.9 + i * 0.45, 0), CYAN_GLOW, rot=(math.pi / 2, 0, 0))
    cyl("rg_beam", 0.1, 3.2, (0, -0.4, 0), GOLD_GLOW, rot=(math.pi / 2, 0, 0))
    flame("rg_f1", (0.0, -1.9, -0.75), 0.6, 0.2)
    flame("rg_f2", (0.0, -1.5, -0.75), 0.45, 0.16)


def pistol(prefix, loc, scale=1.0, rot=(0, 0, 0)):
    """Small handgun facing -Y: slide, frame, grip, trigger guard."""
    s = scale
    parts = [
        box(prefix + "_slide", (0.28 * s, 1.3 * s, 0.3 * s), (0, 0, 0.2 * s), METAL, bevel=0.03 * s),
        box(prefix + "_frame", (0.26 * s, 1.0 * s, 0.18 * s), (0, 0.1 * s, -0.04 * s), POLY, bevel=0.02 * s),
        box(prefix + "_grip", (0.26 * s, 0.36 * s, 0.85 * s), (0, 0.42 * s, -0.45 * s), POLY,
            rot=(-0.25, 0, 0), bevel=0.04 * s),
        torus(prefix + "_guard", 0.16 * s, 0.03 * s, (0, 0.02 * s, -0.22 * s), METAL_L,
              rot=(0, math.pi / 2, 0)),
        cyl(prefix + "_muzzle", 0.06 * s, 0.05 * s, (0, -0.66 * s, 0.2 * s), STEEL,
            rot=(math.pi / 2, 0, 0)),
    ]
    root = bpy.data.objects.new(prefix, None)
    current.objects.link(root)
    for p in parts:
        p.parent = root
    root.location = loc
    root.rotation_euler = rot
    return root


def m_ps_ext_mag():
    coll("mod_pistol_ext_mag")
    box("pm_body", (0.26, 0.4, 1.9), (0, 0, 0), METAL, bevel=0.03)
    box("pm_base", (0.3, 0.46, 0.1), (0, 0, -1.0), POLY, bevel=0.02)
    smg_round("pm_r", (0, 0.03, 0.95), 0.5, rot=(math.pi / 2, 0, 0))
    box("pm_band", (0.3, 0.44, 0.1), (0, 0, 0.0), GREEN_GLOW, bevel=0.01)
    box("pm_plus_h", (0.04, 0.34, 0.09), (0.18, -0.55, -0.5), GREEN_GLOW)
    box("pm_plus_v", (0.04, 0.09, 0.34), (0.18, -0.55, -0.5), GREEN_GLOW)


def m_ps_red_dot():
    coll("mod_pistol_red_dot")
    box("rd_base", (0.6, 1.0, 0.2), (0, 0, -0.5), METAL, bevel=0.04)
    torus("rd_frame", 0.55, 0.1, (0, 0, 0.15), METAL, rot=(math.pi / 2, 0, 0))
    cyl("rd_glass", 0.5, 0.04, (0, 0, 0.15), CYAN_GLOW, rot=(math.pi / 2, 0, 0))
    ico("rd_dot", 0.12, (0, -0.1, 0.15), RED_GLOW, sub=2)


def m_ps_magnum():
    coll("mod_pistol_magnum")
    smg_round("mg_a", (0, 0, -1.0), 2.6, tip=COPPER)
    smg_round("mg_b", (0.5, 0.5, -1.0), 1.7)
    smg_round("mg_c", (-0.5, 0.5, -1.0), 1.7)


def m_ps_speed_loader():
    coll("mod_pistol_speed_loader")
    cyl("sl_body", 0.6, 0.35, (0, 0, -0.4), METAL_L, verts=32)
    cyl("sl_knob", 0.2, 0.3, (0, 0, -0.7), POLY)
    for i in range(6):
        a = i * math.pi / 3
        smg_round(f"sl_r{i}", (math.cos(a) * 0.38, math.sin(a) * 0.38, -0.25), 1.0)
    for i in range(3):
        y = -0.4 + i * 0.32
        box(f"sl_chev{i}a", (0.06, 0.32, 0.08), (0.05, y, 1.05), CYAN_GLOW, rot=(0.7, 0, 0))
        box(f"sl_chev{i}b", (0.06, 0.32, 0.08), (0.05, y, 0.85), CYAN_GLOW, rot=(-0.7, 0, 0))


def m_ps_headhunter():
    coll("mod_pistol_headhunter")
    ico("hh_skull", 0.55, (0, 0, 0.1), STEEL, sub=2)
    box("hh_eye_l", (0.1, 0.16, 0.16), (0.47, -0.2, 0.18), POLY)
    box("hh_eye_r", (0.1, 0.16, 0.16), (0.47, 0.2, 0.18), POLY)
    torus("hh_ring", 0.9, 0.05, (0.3, 0, 0.1), RED_GLOW, rot=(0, math.pi / 2, 0))
    for i in range(4):
        a = i * math.pi / 2
        box(f"hh_tick{i}", (0.06, 0.08, 0.45), (0.3, math.sin(a) * 0.95, 0.1 + math.cos(a) * 0.95),
            RED_GLOW, rot=(-a, 0, 0))


def m_ps_hair_trigger():
    coll("mod_pistol_hair_trigger")
    pistol("ht_gun", (0, 0.2, 0.1), 1.5)
    for i, z in enumerate((0.55, 0.35, 0.15)):
        box(f"ht_line{i}", (0.05, 0.5, 0.05), (0.0, -1.55, z), GOLD_GLOW)


def m_ps_long_barrel():
    coll("mod_pistol_long_barrel")
    pistol("lb_gun", (0, 0.6, 0.0), 1.2)
    cyl("lb_barrel", 0.11, 1.5, (0, -0.8, 0.24), METAL_L, rot=(math.pi / 2, 0, 0))
    for i in range(4):
        torus(f"lb_ring{i}", 0.12, 0.025, (0, -0.4 - i * 0.35, 0.24), STEEL, rot=(math.pi / 2, 0, 0))
    cyl("lb_trace", 0.05, 0.8, (0, -2.0, 0.24), GOLD_GLOW, rot=(math.pi / 2, 0, 0))


def m_ps_execution():
    coll("mod_pistol_execution")
    box("ex_bar", (0.3, 2.0, 0.45), (0, 0, 0.6), POLY, bevel=0.05)
    box("ex_fill", (0.32, 0.3, 0.35), (0, -0.8, 0.6), RED_GLOW, bevel=0.03)
    # A skull under the near-empty bar.
    ico("ex_skull", 0.45, (0, 0, -0.45), STEEL, sub=2)
    box("ex_eye_l", (0.1, 0.14, 0.14), (0.38, -0.16, -0.38), RED_GLOW)
    box("ex_eye_r", (0.1, 0.14, 0.14), (0.38, 0.16, -0.38), RED_GLOW)


def m_ps_chain_shot():
    coll("mod_pistol_chain_shot")
    for i, (y, z) in enumerate(((-0.9, -0.5), (0.0, 0.45), (0.85, -0.35), (0.3, -1.0))):
        ico(f"cs_node{i}", 0.2, (0, y, z), GOLD_GLOW, sub=1)
    bolt("cs_a", [(-0.9, -0.5), (-0.5, 0.15), (0.0, 0.45)], material=GOLD_GLOW)
    bolt("cs_b", [(0.0, 0.45), (0.5, 0.2), (0.85, -0.35)], material=GOLD_GLOW)
    bolt("cs_c", [(0.85, -0.35), (0.55, -0.7), (0.3, -1.0)], material=GOLD_GLOW)


def m_ps_akimbo():
    coll("mod_pistol_akimbo")
    pistol("ak_l", (0.3, 0.35, 0.55), 1.15, rot=(0.12, 0, 0))
    pistol("ak_r", (-0.3, -0.05, -0.55), 1.15, rot=(-0.12, 0, 0))
    for i, (y, z) in enumerate(((-0.75, 0.83), (-1.15, -0.25))):
        cyl(f"ak_trace{i}", 0.045, 0.7, (0.0, y, z), GOLD_GLOW, rot=(math.pi / 2, 0, 0))


MODELS = [
    ("rifle_ext_mag", m_ext_mag),
    ("rifle_laser", m_laser),
    ("rifle_heavy_ammo", m_heavy_ammo),
    ("rifle_fast_reload", m_fast_reload),
    ("rifle_piercing", m_piercing),
    ("rifle_light_trigger", m_light_trigger),
    ("rifle_drum", m_drum),
    ("rifle_marked", m_marked),
    ("rifle_crit", m_crit),
    ("rifle_overload", m_overload),
    ("shotgun_ext_tube", m_sg_ext_tube),
    ("shotgun_choke", m_sg_choke),
    ("shotgun_buckshot", m_sg_buckshot),
    ("shotgun_double_load", m_sg_double_load),
    ("shotgun_flaming", m_sg_flaming),
    ("shotgun_kick", m_sg_kick),
    ("shotgun_extra_charge", m_sg_extra_charge),
    ("shotgun_wildfire", m_sg_wildfire),
    ("shotgun_explosive", m_sg_explosive),
    ("shotgun_dragon", m_sg_dragon),
    ("smg_ext_mag", m_smg_ext_mag),
    ("smg_grip", m_smg_grip),
    ("smg_hollow_points", m_smg_hollow_points),
    ("smg_quick_hands", m_smg_quick_hands),
    ("smg_ricochet", m_smg_ricochet),
    ("smg_turbo", m_smg_turbo),
    ("smg_drum", m_smg_drum),
    ("smg_frenzy", m_smg_frenzy),
    ("smg_shock", m_smg_shock),
    ("smg_storm", m_smg_storm),
    ("sniper_ext_mag", m_sn_ext_mag),
    ("sniper_scope", m_sn_scope),
    ("sniper_heavy_caliber", m_sn_heavy_caliber),
    ("sniper_smooth_bolt", m_sn_smooth_bolt),
    ("sniper_full_pen", m_sn_full_pen),
    ("sniper_fast_reload", m_sn_fast_reload),
    ("sniper_giant_slayer", m_sn_giant_slayer),
    ("sniper_head_burst", m_sn_head_burst),
    ("sniper_crit", m_sn_crit),
    ("sniper_railgun", m_sn_railgun),
    ("pistol_ext_mag", m_ps_ext_mag),
    ("pistol_red_dot", m_ps_red_dot),
    ("pistol_magnum", m_ps_magnum),
    ("pistol_speed_loader", m_ps_speed_loader),
    ("pistol_headhunter", m_ps_headhunter),
    ("pistol_hair_trigger", m_ps_hair_trigger),
    ("pistol_long_barrel", m_ps_long_barrel),
    ("pistol_execution", m_ps_execution),
    ("pistol_chain_shot", m_ps_chain_shot),
    ("pistol_akimbo", m_ps_akimbo),
]
for _, build in MODELS:
    build()

# ---------------------------------------------------------------- render setup
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = scene.render.resolution_y = 256
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
world = bpy.data.worlds.new("ModWorld")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.32, 0.34, 0.4, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
scene.world = world

lights = bpy.data.collections.new("mod_lights")
scene.collection.children.link(lights)


def light(name, kind, energy, loc, color=(1, 1, 1)):
    d = bpy.data.lights.new(name, kind)
    d.energy = energy
    d.color = color
    if kind == "AREA":
        d.size = 3
    o = bpy.data.objects.new(name, d)
    lights.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


light("key", "AREA", 900, (5, -4, 5))
light("fill", "AREA", 300, (-5, -3, 1), (0.75, 0.85, 1))
light("rim", "AREA", 700, (-2, 5, 4), (1, 0.9, 0.75))

cam_data = bpy.data.cameras.new("mod_cam")
cam_data.lens = 70
cam = bpy.data.objects.new("mod_cam", cam_data)
lights.objects.link(cam)
scene.camera = cam
# 3/4 view from the front-right, slightly above.
direction = Vector((1.0, -0.85, 0.55)).normalized()


def frame(c):
    """Points the camera at the collection's bounding sphere."""
    bpy.context.view_layer.update()
    pts = []
    for o in c.all_objects:
        if o.type != "MESH":
            continue
        pts += [o.matrix_world @ Vector(v) for v in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    center = (lo + hi) / 2
    radius = (hi - lo).length / 2
    fov = 2 * math.atan(cam_data.sensor_width / (2 * cam_data.lens))
    dist = radius / math.sin(fov / 2) * 0.96
    cam.location = center + direction * dist
    cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()


import os

os.makedirs(bpy.path.abspath(OUT), exist_ok=True)
names = [n for n, _ in MODELS]
for n in names:
    for m in names:
        bpy.data.collections["mod_" + m].hide_render = m != n
    frame(bpy.data.collections["mod_" + n])
    scene.render.filepath = os.path.join(bpy.path.abspath(OUT), n + ".png")
    bpy.ops.render.render(write_still=True)
    print("RENDERED", n)

# Lay the models out side by side for the .blend (and keep this script inside it).
for i, n in enumerate(names):
    c = bpy.data.collections["mod_" + n]
    c.hide_render = False
    for o in c.objects:
        if o.parent is None:
            o.location.x += (i % 10 - 4.5) * 3.2
            o.location.y += (i // 10) * 5
if BLEND_OUT:
    txt = bpy.data.texts.new("build_mod_icons")
    txt.from_string(open(__file__, encoding="utf8").read())
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print("SAVED", BLEND_OUT)
