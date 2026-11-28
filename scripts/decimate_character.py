# Background Blender: decimate a character copy and export <id>_game.glb (never saves the .blend).
# Usage: blender -b <file.blend> --python decimate_export.py -- <out.glb> <ratio> [<preview.png>]
import sys
import bpy

args = sys.argv[sys.argv.index("--") + 1:]
out, ratio = args[0], float(args[1])
preview = args[2] if len(args) > 2 else None

meshes = [o for o in bpy.data.objects if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]
rigs = [o for o in bpy.data.objects if o.type == "ARMATURE"]
before = after = 0
dg = bpy.context.evaluated_depsgraph_get()
for o in meshes:
    before += sum(len(p.vertices) - 2 for p in o.data.polygons)
    mod = o.modifiers.new("GameDecimate", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    # Decimate before the armature so the export applies it to the rest mesh.
    with bpy.context.temp_override(object=o):
        bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
dg = bpy.context.evaluated_depsgraph_get()
dg.update()
for o in meshes:
    ev = o.evaluated_get(dg)
    me = ev.to_mesh()
    after += sum(len(p.vertices) - 2 for p in me.polygons)
    ev.to_mesh_clear()

for o in bpy.context.view_layer.objects:
    o.select_set(o in meshes or o in rigs)
bpy.context.view_layer.objects.active = rigs[0] if rigs else None
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_apply=True,
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_force_sampling=True,
    export_def_bones=False,
    export_cameras=False,
    export_lights=False,
)
print(f"GAMEEXPORT {out} tris {before} -> {after}")

if preview:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.render.resolution_x = 900
    scene.render.resolution_y = 600
    scene.render.filepath = preview
    cam_data = bpy.data.cameras.new("GameCheckCam")
    cam = bpy.data.objects.new("GameCheckCam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = (0.0, -3.2, 1.4)
    cam.rotation_euler = (1.33, 0.0, 0.0)
    cam_data.lens = 50
    scene.camera = cam
    for o in bpy.data.objects:
        if o.type in {"MESH", "ARMATURE"} and o not in meshes and o not in rigs:
            o.hide_render = True
    bpy.ops.render.render(write_still=True)
    print(f"GAMEPREVIEW {preview}")
