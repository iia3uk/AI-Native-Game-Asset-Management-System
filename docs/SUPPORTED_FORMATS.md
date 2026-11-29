# Supported formats

The asset card and import manifest record the features recovered for each file. Engine and package versions, codecs, sidecars and resource limits affect the available outputs.

## Packages and projects

| Input | Independent output | Optional tools and limitations |
| --- | --- | --- |
| Unity `.unitypackage` | Supported originals, Unity text metadata and material bindings | Direct GLB for supported static and skinned text Prefabs, static nested instances and variants, fixed bone weights, referenced legacy transform clips, Lit PNG maps and static colliders. Blender-converted FBX GLBs can use explicit Unity Lit material remaps. Optional Unity Editor for additional formats. Triangle colliders require Defold 1.13.2 or later |
| Unity project or local UPM folder | Supported assets and local dependencies with GUID links | Optional matching Unity Editor and Blender. Registry dependencies and UPM tarballs are outside this workflow |
| UnityFS `.bundle`, `.unity3d` | PNG textures and supported sprites, static and skinned GLB, material bindings, box, sphere and capsule descriptions, and PCM WAV | Stored and LZ4 blocks. Selected stock Built-in, URP and HDRP material properties are restored. Primitive colliders require an unambiguous MeshFilter owner. Optional Blender FBX |
| Binary Unity `.asset`, `.assets` | Supported PNG, WAV, GLB and primitive collider descriptions with embedded schemas. Supported Player textures and PCM audio using verified layouts | Little-endian formats 22 and 23. Keep matching `.resS` and `.resource` companions. Optional Blender FBX |
| Loose Unreal assets or `Content` folder | Supported UE4 source assets and versioned UE4.27 cooked textures, materials, audio, mesh LODs and collision | Automation can import one selected folder as a grouped set. Keep `.uexp`, `.ubulk` and `.uptnl` companions. Optional UE Viewer or Blender for additional supported scenarios |
| Unreal `.uproject` or trusted Content folder | Inspection and the supported loose asset workflow | Optional Unreal Editor 5.1 or later for the editor-assisted export |
| Unreal `.pak` | Supported original files and versioned UE4.27 cooked PNG, WAV, Ogg, material JSON, static and skinned GLB, and collision artifacts | Stock supported Pak layouts with stored or Zlib entries. Complex As Simple supports bounded inline PhysX PC triangle data. Optional Blender FBX |
| Unreal IoStore `.utoc`, `.ucas` | Named chunk preservation and supported UE5.3/5.4 versioned Zen textures, WAV, Ogg, static LODs, material bindings and collision | Directory-indexed, unencrypted and unsigned TOC versions 2–8 with stored or Zlib blocks. Keep all partitions together. Optional Blender FBX |

Encrypted archives, many unversioned Unreal layouts, virtual textures, Nanite cluster geometry and engine-specific shader graphs have limited or unavailable conversion. Check the manifest for skipped input and the native files available for export. [Import guide](USER_GUIDE.md#import-a-unity-package).

## Library and previews

| Use | Supported input |
| --- | --- |
| Direct 3D preview | GLB, glTF, VRM, FBX, OBJ, STL, PLY, DAE, 3DS, 3MF, AMF, KMZ, LWO, WRL/VRML, VOX, OFF, VTK/VTP, PCD, XYZ, BVH, DRC, MD2, GCODE, LDR/MPD, PDB, 3DM |
| 3D preview through Blender | BLEND, USD, USDA, USDC, USDZ, ABC |
| Direct image preview | PNG/APNG, JPEG, WebP, GIF, BMP, AVIF, ICO, SVG |
| Indexed support files | Includes material descriptions, known companions and references, and image/audio formats that may require another tool |
| Embedded audio player | WAV and Ogg, with repeat |
| Verified thumbnail, similarity and visual AI | GLB, glTF, VRM, OBJ and supported 8-bit PNG |

Model support depends on the file variant and available local dependencies. The viewer and background thumbnail renderer have separate format and resource limits. [Viewer guide](USER_GUIDE.md#preview-an-asset).
