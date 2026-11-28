import json
from pathlib import Path
import sys

import bpy


source, output = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
assert "FINISHED" in bpy.ops.import_scene.fbx(filepath=source, use_image_search=False)
meshes = []
for mesh in bpy.context.scene.objects:
    if mesh.type != "MESH":
        continue
    rig = next(modifier.object for modifier in mesh.modifiers if modifier.type == "ARMATURE")
    meshes.append({
        "bones": sorted(bone.name for bone in rig.data.bones),
        "weights": [{mesh.vertex_groups[item.group].name: item.weight for item in vertex.groups if item.weight > 0}
                    for vertex in mesh.data.vertices],
        "materials": [item.material.name for item in mesh.material_slots],
        "uvLayers": len(mesh.data.uv_layers),
    })
actions = {}
fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
for action in bpy.data.actions:
    name = action.name.split("|")[-1]
    start, end = action.frame_range
    curves = [curve for layer in action.layers for strip in layer.strips for slot in action.slots
              if (bag := strip.channelbag(slot)) for curve in bag.fcurves]
    head_x = next((curve for curve in curves if curve.data_path == 'pose.bones["Head"].location'
                   and curve.array_index == 0), None)
    arm = [curve for curve in curves if curve.data_path.startswith('pose.bones["Arm"].rotation_')]
    actions[name] = {
        "duration": (end - start) / fps,
        "location": [max(point.co[1] for point in curve.keyframe_points) -
                     min(point.co[1] for point in curve.keyframe_points)
                     for curve in curves if curve.data_path == 'pose.bones["Head"].location'],
        "scale": [max(point.co[1] for point in curve.keyframe_points) -
                  min(point.co[1] for point in curve.keyframe_points)
                  for curve in curves if curve.data_path == 'pose.bones["Head"].scale'],
        "headX": [head_x.evaluate(start + time * fps) - head_x.evaluate(start)
                  for time in (.1875, .375, .625, 1.375)] if head_x else [],
        "armRotation": [max(point.co[1] for point in curve.keyframe_points) -
                        min(point.co[1] for point in curve.keyframe_points) for curve in arm],
    }
Path(output).write_text(json.dumps({"meshes": meshes, "actions": actions}), encoding="utf-8")
