"""
Trooper clips for the M60 (user 2026-12-24): `hold_m60` 0-24, `fire_m60` 0-4 and `reload_m60` 0-84,
frame by frame with the clips of `art/weapons/build_m60.py`. Uses the pose helpers saved in
trooper_base.blend (text block `weapons_set2_anims.py`). The other characters have the same rig and
borrow these clips in the game (`shareWeaponClips` in render/characters.ts).

    D:/apps/Blender/blender.exe -b art/characters/trooper_base.blend --python art/characters/m60_anims.py [-- preview <dir>]

Without `preview` it saves the .blend and exports trooper_base.glb + trooper_base_game.glb.
"""
import math
import os
import shutil
import sys

import bpy
from mathutils import Vector

bpy.context.preferences.filepaths.save_version = 0
HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ns = {"__name__": "weapons_set2_anims"}
exec(bpy.data.texts["weapons_set2_anims.py"].as_string(), ns)
smooth, at, ik = ns["smoothstep"], ns["weapon_point_world"], ns["solve_arm_ik_world"]
pose, action = ns["pose_weapon_base_2"], ns["create_or_replace_action"]

# Points in the weapon's space (game size), as in WEAPON_META_2.
GRIP_L = Vector((-0.0248, -0.080, 0.022))
LATCH = Vector((-0.0248, 0.046, 0.088))
HINGE = Vector((-0.0248, -0.0605, 0.0792))
BELT = Vector((0.018, -0.018, 0.050))
BOLT = Vector((-0.054, -0.0666, 0.056))
ns["WEAPON_META_2"]["m60"] = {
    "grip_r": Vector((-0.0248, 0.018, -0.002)),
    "grip_l": GRIP_L,
    "spine": (9.0, -40.0, 0.0),
    "head": (-7.0, 40.0, 0.0),
    "grip_pos": Vector((-0.112, -0.178, 0.262)),
    "wp_rot": (0.0, 0.0, 10.0),
}
POUCH = Vector((0.135, -0.075, 0.215))
POLE_L = Vector((0.90, -0.25, -0.35))
POLE_R = Vector((-0.90, 0.10, -0.30))
arm = bpy.data.objects["TrooperRig"]
bpy.context.scene.render.fps = 24


def path(keys, f):
    """Eased point between (frame, point) keys."""
    if f <= keys[0][0]:
        return keys[0][1].copy()
    for (f0, a), (f1, b) in zip(keys, keys[1:]):
        if f <= f1:
            return a.lerp(b, smooth((f - f0) / (f1 - f0)))
    return keys[-1][1].copy()


def hold(f, end, rot, loc, scl):
    pose(arm, "m60", rot, loc, sway=math.sin(2 * math.pi * f / end))


def fire(f, end, rot, loc, scl):
    k = {0: 0.0, 1: 1.0, 2: 0.62, 3: 0.24, 4: 0.0}[f]
    pose(arm, "m60", rot, loc, kick_back=0.42 * k, kick_pitch=2.6 * k)


def cover_angle(f):
    """The cover's rotation, like the `m60_reload` clip."""
    if f <= 10:
        return 0.0
    if f <= 16:
        return 0.98 * (f - 10) / 6.0
    if f <= 50:
        return 0.98
    if f <= 55:
        return 0.98 * (1 - (f - 50) / 5.0)
    return 0.0


def latch_at(f):
    a = cover_angle(f)
    d = LATCH - HINGE
    return HINGE + Vector((0, d.y * math.cos(a) - d.z * math.sin(a), d.y * math.sin(a) + d.z * math.cos(a)))


def reload(f, end, rot, loc, scl):
    # Gun tilted to show the open tray; rolled the other way for the charging handle.
    up = smooth(f / 8.0) if f < 58 else 1.0 - smooth((f - 58) / 6.0)
    rack = math.sin(math.pi * (f - 60) / 20.0) if 60 <= f <= 80 else 0.0
    slap = math.sin(math.pi * (f - 53) / 6.0) if 53 <= f <= 59 else 0.0
    r_pt = None
    if 60 <= f <= 82:
        grip_r = ns["WEAPON_META_2"]["m60"]["grip_r"]
        back = BOLT + Vector((-0.004, 0.062, 0.004))
        r_pt = path([(60, grip_r), (65, BOLT), (69, back), (71, back), (74, BOLT), (82, grip_r)], f)
    pose(arm, "m60", rot, loc, tilt_roll=-14.0 * up + 16.0 * rack, tilt_pitch=9.0 * up + 5.0 * rack - 4.0 * slap,
         shift_fwd=0.040 * up + 0.030 * rack, right_target_local=r_pt, pole_r=POLE_R if r_pt is not None else None)
    if f > 66:
        return
    grip, latch, belt = at(arm, GRIP_L), at(arm, latch_at(f)), at(arm, BELT)
    pulled = at(arm, BELT + Vector((0.055, 0.0, -0.075)))
    feed = at(arm, BELT + Vector((0.040, 0.0, -0.025)))
    seated = at(arm, BELT + Vector((0.004, 0.0, 0.012)))
    tgt = path([(0, grip), (9, latch), (16, latch), (20, belt), (26, pulled), (31, POUCH), (35, feed), (42, seated),
                (45, seated), (50, latch), (59, latch), (66, grip)], f)
    ik(arm, "L", tgt, pole_dir_world=POLE_L)


action(arm, "Trooper_hold_m60", 24, hold, frame_step=2)
action(arm, "Trooper_fire_m60", 4, fire)
action(arm, "Trooper_reload_m60", 84, reload)


def preview(out):
    """Contact frames with the real gun in the hand (nothing is saved)."""
    os.makedirs(out, exist_ok=True)
    src = os.path.join(HERE, "..", "weapons", "weapons.blend")
    with bpy.data.libraries.load(src, link=False) as (a, b):
        b.collections = ["m60"]
    col = bpy.data.collections["m60"]
    bpy.context.scene.collection.children.link(col)
    body = col.objects["m60"]
    parts = [o for o in col.objects if o.animation_data]
    holder = bpy.data.objects.new("holder", None)
    bpy.context.scene.collection.objects.link(holder)
    body.parent = holder
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.color_type = 'MATERIAL'
    sc.display.shading.light = 'STUDIO'
    sc.render.resolution_x, sc.render.resolution_y = 420, 420
    cam = bpy.data.objects.new("pcam", bpy.data.cameras.new("pcam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 0.8
    views = {"left": Vector((1.1, -1.6, 0.6)), "right": Vector((-1.5, -1.0, 0.6))}
    ctr = Vector((0, -0.15, 0.32))
    sc.world = sc.world or bpy.data.worlds.new("w")
    sc.world.color = (0.45, 0.5, 0.55)
    sc.display.shading.background_type = 'WORLD'
    shots = [("hold", 0), ("fire", 1)] + [("reload", f) for f in (8, 15, 22, 27, 34, 41, 46, 53, 58, 66, 70, 78)]
    for clip, f in shots:
        ns["set_action_frame"](arm, f"Trooper_{clip}_m60", f)
        for o in parts:
            for tr in o.animation_data.nla_tracks:
                tr.mute = not (tr.name == f"m60_{clip}" or tr.name.startswith(f"m60_{clip}_"))
        sc.frame_set(f)
        holder.matrix_world = arm.matrix_world @ arm.pose.bones["weapon.R"].matrix
        for v, d in views.items():
            cam.location = ctr + d
            cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = os.path.join(out, f"{v}_{clip}_{f:02d}.png")
            bpy.ops.render.render(write_still=True)


def grip_error():
    ns["set_action_frame"](arm, "Trooper_hold_m60", 6)
    for side, p in (("L", GRIP_L), ("R", ns["WEAPON_META_2"]["m60"]["grip_r"])):
        h = arm.pose.bones[f"hand.{side}"]
        palm = (arm.matrix_world @ h.matrix) @ Vector((0, h.bone.length * 0.45, 0))
        print("GRIP", side, round((palm - at(arm, p)).length * 1000, 1), "mm")


grip_error()
if ARGS[:1] == ["preview"]:
    preview(ARGS[1])
else:
    ns["set_action_frame"](arm, "Trooper_idle", 0)
    blend = os.path.join(HERE, "trooper_base.blend")
    text = bpy.data.texts.get("m60_anims.py") or bpy.data.texts.new("m60_anims.py")
    text.clear()
    text.write(open(os.path.abspath(__file__), encoding="utf-8").read())
    bpy.ops.wm.save_as_mainfile(filepath=blend)
    mesh = bpy.data.objects["Trooper"]
    for o in bpy.context.view_layer.objects:
        o.select_set(o in (arm, mesh))
    bpy.context.view_layer.objects.active = arm
    glb = os.path.join(HERE, "trooper_base.glb")
    # Same settings as trooper_hd_upgrade.py.
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_yup=True,
                              export_animations=True, export_animation_mode='ACTIONS', export_bake_animation=True,
                              export_def_bones=False, export_apply=False)
    shutil.copyfile(glb, os.path.join(HERE, "trooper_base_game.glb"))
    print("SAVED", os.path.getsize(glb))
