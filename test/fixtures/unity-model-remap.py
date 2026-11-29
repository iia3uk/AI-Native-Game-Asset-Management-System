import sys

import bpy


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_cube_add(size=1)
obj = bpy.context.object
obj.name = "ModelNode"
obj.data.name = "ModelGeometry"
material = bpy.data.materials.new("EmbeddedSlot")
material.diffuse_color = (0.75, 0.75, 0.75, 1)
obj.data.materials.append(material)
if sys.argv[-1] == "multiple":
    bpy.ops.mesh.primitive_cone_add(vertices=3)
    second = bpy.context.object
    second.name = "IndependentNode"
    second.data.name = "IndependentGeometry"
    second.location.x = 4
    second.data.materials.append(material)
    obj.select_set(True)
bpy.ops.export_scene.fbx(
    filepath=sys.argv[-2], use_selection=True, path_mode="COPY",
    apply_scale_options="FBX_SCALE_NONE" if sys.argv[-1] == "single" else "FBX_SCALE_UNITS",
)
