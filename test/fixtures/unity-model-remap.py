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
bpy.ops.export_scene.fbx(filepath=sys.argv[-1], use_selection=True, path_mode="COPY")
