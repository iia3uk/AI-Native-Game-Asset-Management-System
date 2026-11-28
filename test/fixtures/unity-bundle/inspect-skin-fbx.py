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
Path(output).write_text(json.dumps(meshes), encoding="utf-8")
