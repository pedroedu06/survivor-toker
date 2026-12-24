"""
Trooper clips for the pickaxe (user 2026-12-24: a top-down strike): `hold_pickaxe` 0-24 and
`fire_pickaxe` 0-26. He lifts it on his right (the big head leaves no room above), brings it down in
front of him and the point hits the ground on frame IMPACT, then pulls it out. Uses the pose helpers
saved in trooper_base.blend (`weapons_set2_anims.py`). The other characters borrow these clips in the
game (`shareWeaponClips` in render/characters.ts).

    D:/apps/Blender/blender.exe -b art/characters/trooper_base.blend --python art/characters/pickaxe_anims.py [-- preview <dir>]

Without `preview` it saves the .blend and exports trooper_base.glb + trooper_base_game.glb.
"""
import math
import os
import shutil
import sys

import bpy
from mathutils import Matrix, Vector

bpy.context.preferences.filepaths.save_version = 0
HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ns = {"__name__": "weapons_set2_anims"}
exec(bpy.data.texts["weapons_set2_anims.py"].as_string(), ns)
smooth, at, ik, action = ns["smoothstep"], ns["weapon_point_world"], ns["solve_arm_ik_world"], ns["create_or_replace_action"]
arm = bpy.data.objects["TrooperRig"]
bpy.context.scene.render.fps = 24

# Hands on the handle (weapon space): the right one up, the left one near the knob.
GRIP_R, GRIP_L = Vector((0, -0.055, 0)), Vector((0, 0.040, 0))
POLE_R, POLE_L = Vector((-0.85, 0.35, -0.45)), Vector((0.80, -0.30, -0.55))
IMPACT = 10


def turn(handle, point):
    """Orientation with the handle (grip to head) along `handle` and the striking point along `point`."""
    y = -Vector(handle).normalized()
    x = Vector(point)
    x = (x - y * x.dot(y)).normalized()
    return Matrix((x, y, x.cross(y))).transposed().to_quaternion()


# (frame, right hand, orientation, spine pitch / yaw, ease into this key)
REST = (Vector((-0.120, -0.175, 0.345)), turn((-0.30, -0.62, 0.72), (0.05, -0.75, -0.62)), (8.0, -26.0))
UP = (Vector((-0.225, -0.085, 0.500)), turn((-0.70, 0.12, 0.72), (-0.10, -0.95, 0.10)), (-9.0, -44.0))
TOP = (Vector((-0.230, -0.070, 0.515)), turn((-0.72, 0.30, 0.66), (-0.10, -0.92, 0.32)), (-12.0, -46.0))
HIT = (Vector((-0.045, -0.225, 0.300)), turn((0.02, -0.91, -0.42), (0.0, 0.42, -0.91)), (30.0, 2.0))
BOUNCE = (Vector((-0.045, -0.222, 0.312)), turn((0.02, -0.95, -0.30), (0.0, 0.30, -0.95)), (28.0, 2.0))
KEYS = [(0, REST, None), (6, UP, "out"), (8, TOP, "smooth"), (IMPACT, HIT, "in"), (12, BOUNCE, "out"), (15, HIT, "smooth"),
        (21, (Vector((-0.110, -0.185, 0.385)), turn((-0.22, -0.52, 0.82), (0.05, -0.82, -0.52)), (4.0, -26.0)), "smooth"),
        (26, REST, "smooth")]
EASE = {"smooth": smooth, "out": lambda t: 1 - (1 - t) ** 2, "in": lambda t: t ** 1.7}


def sample(f):
    for (f0, a, _), (f1, b, ease) in zip(KEYS, KEYS[1:]):
        if f <= f1:
            t = EASE[ease]((f - f0) / (f1 - f0))
            return a[0].lerp(b[0], t), a[1].slerp(b[1], t), tuple(p + (q - p) * t for p, q in zip(a[2], b[2]))
    return KEYS[-1][1]


def pose(rot, hand, quat, lean, sway=0.0):
    pitch, yaw = lean
    rot("spine", pitch + 1.5 * sway, yaw, 0.0)
    rot("head", -0.55 * pitch - sway, -yaw, 0.0)
    ik(arm, "R", hand + Vector((0, 0, 0.004 * sway)), pole_dir_world=POLE_R)
    h = arm.pose.bones["hand.R"]
    palm = (arm.matrix_world @ h.matrix) @ Vector((0, h.bone.length * 0.45, 0))
    ns["set_weapon_world_transform"](arm, GRIP_R, palm, quat.to_euler())
    ik(arm, "L", at(arm, GRIP_L), pole_dir_world=POLE_L)


def hold(f, end, rot, loc, scl):
    pose(rot, *REST, sway=math.sin(2 * math.pi * f / end))


def fire(f, end, rot, loc, scl):
    pose(rot, *sample(f))


action(arm, "Trooper_hold_pickaxe", 24, hold, frame_step=2)
action(arm, "Trooper_fire_pickaxe", 26, fire)


def check():
    """Hands on the handle and where the point goes (the impact is its lowest frame)."""
    for f in (0, 3, 6, 8, 9, IMPACT, 12, 15, 21, 26):
        ns["set_action_frame"](arm, "Trooper_fire_pickaxe", f)
        h = arm.pose.bones["hand.L"]
        palm = (arm.matrix_world @ h.matrix) @ Vector((0, h.bone.length * 0.45, 0))
        tip = at(arm, Vector((0.132, -0.373, 0)))
        print("F", f, "left hand off", round((palm - at(arm, GRIP_L)).length * 1000), "mm  point", [round(v, 3) for v in tip])


def preview(out):
    os.makedirs(out, exist_ok=True)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, "..", "weapons", "pickaxe.glb"))
    body = next(o for o in bpy.data.objects if o not in before and o.type == "MESH")
    body.parent = None
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.color_type = 'MATERIAL'
    sc.world = sc.world or bpy.data.worlds.new("w")
    sc.world.color = (0.45, 0.5, 0.55)
    sc.display.shading.background_type = 'WORLD'
    sc.render.resolution_x = sc.render.resolution_y = 420
    cam = bpy.data.objects.new("pcam", bpy.data.cameras.new("pcam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 1.6
    ctr = Vector((0, -0.12, 0.5))
    body.rotation_mode = 'QUATERNION'
    for clip, f in [("hold", 0)] + [("fire", f) for f in (3, 6, 8, 9, IMPACT, 12, 17, 21, 24)]:
        ns["set_action_frame"](arm, f"Trooper_{clip}_pickaxe", f)
        body.matrix_world = arm.matrix_world @ arm.pose.bones["weapon.R"].matrix
        for v, d in {"side": Vector((-1.9, -0.9, 0.5)), "game": Vector((0.7, -1.6, 1.7))}.items():
            cam.location = ctr + d
            cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = os.path.join(out, f"{v}_{clip}_{f:02d}.png")
            bpy.ops.render.render(write_still=True)


check()
if ARGS[:1] == ["preview"]:
    preview(ARGS[1])
else:
    ns["set_action_frame"](arm, "Trooper_idle", 0)
    text = bpy.data.texts.get("pickaxe_anims.py") or bpy.data.texts.new("pickaxe_anims.py")
    text.clear()
    text.write(open(os.path.abspath(__file__), encoding="utf-8").read())
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "trooper_base.blend"))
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
