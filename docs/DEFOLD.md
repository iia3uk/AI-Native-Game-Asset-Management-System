# Defold asset pipeline

Defold is the primary game engine target. Asset Viewer extracts Unity and Unreal inputs through the existing format-specific importers and uses the shared catalog and project budgets. Native resource generation lives under `core/engines/defold/`.

## From a package to game objects

1. Import a supported Unity or Unreal package with GLB selected and wait for the output library scan.
2. Open the completed job and choose **Подготовить коллекцию Defold**. The importer selects eligible indexed artifacts from that job, prioritizes recovered model derivatives and groups them by model bytes and object count. Each collection holds up to 100 members. Preparing the same job again opens the existing project.
3. In Projects, choose **Передать файлы в движок** and select a staging destination outside your game project and asset libraries. Review the collection, then publish the files.
4. Open the generated collection or import it with the optional editor extension. The manifest lists resource files, skipped assets, SHA-256 hashes, material limitations and the Bob build status.

The export contains models, prototypes and a collection. An animated model with one clip receives an animationset and a default animation named after the file. A model with multiple clips references the glTF directly so the builder can load all of them. PNG and JPEG assets receive sprites and atlases. WAV and Ogg assets receive sound components. The source models and linked buffers retain their original bytes.

Bob 1.14.0 and 1.14.1 accept up to four bone influences per vertex. When a model has additional joint and weight sets, Asset Viewer generates a Defold glTF with the four strongest weights normalized to sum to one. It reuses the verified source buffers for geometry, UVs, inverse bind matrices, images and animation curves. The handoff records the number of affected vertices and the maximum discarded share of a vertex's total weight. Sparse or compressed extra weight streams require review. PNG and JPEG material maps can also be read from buffer views in verified external glTF buffers. [Defold 1.14.1 model importer](https://github.com/defold/defold/blob/1.14.1/engine/modelc/src/modelimporter_gltf.cpp#L997-L1027).

Defold 1.14.0 and 1.14.1 need sampled keys for cubic glTF translation, rotation and scale tracks. The handoff prepares those keys with bounded adaptive sampling and keeps the original curves in the source model. The generated scene can share one extra buffer for sampled animation and adapted skin weights. The report records the converted tracks and emitted keys. [Defold 1.14.1 animation channel loader](https://github.com/defold/defold/blob/1.14.1/engine/modelc/src/modelimporter_gltf.cpp#L1705).

When preparing a new Unreal package collection, Asset Viewer uses the exact material-bound glTF for a static mesh when the import records that it produced the selected GLB. The indexed geometry and material metrics must match, and the external buffer and textures must match the same import. Shared glTF texture dependencies are copied once per collection and do not create extra sprites. Models that use embedded maps share generated texture files when their bytes match. The catalog retains its individual source assets and previously saved collections retain their selected entries.

For Unity FBX files converted with Blender, the importer follows explicit ModelImporter material remaps. Compatible Standard, URP Lit and HDRP Lit settings and supported source PNGs supply the GLB material. Exact source textures used in the model remain available in the asset's composition and are treated as dependencies when preparing a Defold collection. Missing or ambiguous slots and unsupported settings appear in the import report. Reimport an older package to apply the current recipe.

For a legacy UE Viewer glTF missing base color, the exporter can resolve a unique material dump and its exact named textures within the same indexed pack. It creates a separate bound glTF and repairs invalid legacy position bounds, normals and tangents where possible. The source glTF and its geometry buffer are preserved, and the manifest records restored slots.

Use the indexed file's manual tags to describe the intended Defold component. `defold-tiles-32x32` specifies a 32 by 32 pixel tile grid. Use the actual width and height for other sheets. `defold-box` requests a static box collider where the imported static mesh has valid scene bounds. The connected project's 2D or 3D physics setting determines which bounds apply. The collider uses group `asset` and mask `actor`.

Unreal package handoffs reuse authored box, sphere, capsule and convex collision shapes from the verified import. The exporter associates the collision description with the exact static model output and converts centimeters and axes to match the extracted glTF. The resulting `.collisionobject` is attached to the game object as static geometry. An Unreal package project uses 3D physics until it is linked to a Defold project, whose setting then takes precedence. In 2D, the plan reports that the Unreal shapes require 3D. The `defold-box` tag requests a bounds collider in either physics mode.

For a supported cooked UE4 package in **Use Complex Collision As Simple** mode, the importer reads the triangle mesh stored in the model's own BodySetup. This keeps the collision geometry chosen at cook time, even when it differs from the rendered LOD. Defold 1.13.2 or later uses a separate collision GLB for the static object. The exporter reports unsupported, oversized or damaged PhysX data and leaves the render model available. Reimport older cooked packages to regenerate the collision description. [Unreal collision complexity](https://dev.epicgames.com/documentation/unreal-engine/simple-versus-complex-collision-in-unreal-engine) · [Defold mesh collision](https://defold.com/manuals/physics-shapes/#hull-and-mesh-shapes-in-3d).

The handoff reports unavailable shapes and source settings that require review. Query-only or disabled shapes and nonunit BodySetup build scales require review. Complex-only handoffs currently require the inline little-endian PhysX PC format with one triangle mesh. Uncooked Unreal collision and UE5 Chaos data still need review when configured as complex-only. The editor extension requires the same physics type as the handoff when installing game objects with collisions.

UnityFS AssetBundles and supported standalone serialized Unity files with embedded type trees supply box, sphere and capsule colliders. The decoder follows each collider's GameObject and its MeshFilter to the exact static mesh. The Defold export preserves model-local centers, dimensions and capsule axis. Conflicting uses of the same mesh are reported for review. Disabled colliders are excluded. Trigger, MeshCollider, layer overrides and Rigidbody on the owning GameObject require review. A package project with transferable Unity shapes defaults to 3D physics. [Unity box collider](https://docs.unity3d.com/Manual/class-BoxCollider.html) · [Unity capsule collider](https://docs.unity3d.com/Manual/class-CapsuleCollider.html).

The package importer selects **GLB для Defold и предпросмотра** by default. In **Без редактора** mode it converts supported static Unity Prefabs from a package or project folder. The model must refer to an in-package, uncompressed text Mesh `.asset` with a supported vertex layout. The importer preserves the hierarchy, transforms, submeshes, UVs and tangents. It follows exact material and texture references to embed supported Lit PNG maps, including base color, metallic and roughness, normals, occlusion and emission. Normal maps need a mesh with normals, tangents and the appropriate UV channel. The generated collection uses one Defold game object for the entire Prefab and includes verified static colliders. The import report identifies missing maps and unsupported material setups. Reimport existing packages to use this recipe. [Unity text serialization](https://docs.unity.com/en-us/engine/6000.6/manual/working-with-scenes/text-scene-format/format-description) · [Defold models](https://defold.com/manuals/model/).

The direct recipe reports other components, binary or imported mesh references, and unsupported material layouts for Unity processing. It flags triggers and unsupported collider settings for review. Choose **С редактором** and **GLB** to use the installed Unity 6 editor and Blender bridge for supported assets. This path retains separately editable Prefab parts and recovers supported missing base-color maps by exact material and texture ID. Both paths retain the original files. [Unity FBX Exporter](https://docs.unity3d.com/cn/current/Manual/com.unity.formats.fbx.html).

Direct import also expands supported static nested Prefabs and variants from the same verified package. Each instance keeps its own positions, rotations, scale and supported overrides, including name, visibility, existing material slots, mesh references and static collider properties. The report identifies missing or cyclic references, structural edits and overrides that require Unity processing. Objects added to or removed from an instance and override targets without a serialized object ID in the immediate source require the editor path. Reimport existing packages to use this recipe. [Unity Prefab instance overrides](https://docs.unity3d.com/6000.0/Documentation/Manual/PrefabInstanceOverrides.html).

Direct import supports skinned text Prefabs with an uncompressed text Mesh, fixed bone influences and an explicit local rig. It follows the renderer's bone order and preserves inverse binds, weights, UVs and supported Lit maps. An enabled legacy Animation component can add verified `.anim` transform curves through explicit references and unambiguous hierarchy paths. Animator controllers, imported FBX mesh references, variable weight data, morphs, animation events and unsupported clip layouts require Unity processing. Colliders on skinned or animated Prefabs need separate setup. [Unity bind poses](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Mesh-bindposes.html).

Both recipes use the mesh assigned to a static Prefab MeshCollider. The direct recipe requires default cooking settings and a supported uncompressed text Mesh from the same package. A convex collider becomes a 3D hull. A non-convex collider keeps its nondegenerate triangles, including openings, in a separate collision GLB. The exporter applies the child transform and fixes winding for mirrored transforms. Triangle colliders require Defold 1.13.2 or later. A plan targeting an older version keeps the supported shapes and reports the skipped mesh. Installing an existing triangle-mesh handoff requires a compatible editor. The report flags missing meshes, unsupported settings and exceeded geometry limits. Reimport existing packages to generate the direct collision output. [Unity MeshCollider](https://docs.unity3d.com/6000.0/Documentation/Manual/class-MeshCollider.html) · [Defold mesh collision](https://defold.com/manuals/physics-shapes/#hull-and-mesh-shapes-in-3d).

## Project connection and platform

In **Проекты**, select Defold and save the path to `game.project`. **Проверить ресурсы** reads the project settings and shows counts by resource type. Use `defold-project` in the CLI for the relative resource paths. The application treats connected project files as read-only during inspection and export.

In **Проект Defold**, choose an installed editor to save its version and engine SHA-1. You can also enter the version manually. Editing the version clears the saved SHA-1. Clearing the version returns the project to the default Bob configuration. The version is chosen separately from `game.project`, whose library settings can specify a minimum version. [Defold project settings](https://defold.com/manuals/project-settings/).

The platform field recognizes `Desktop`, `Mobile`, `Android`, `iOS` and `HTML5`. Presets supply default limits of 100,000 triangles and 4096 px for Desktop, or 20,000 triangles and 2048 px for Mobile and HTML5. Project-specific limits take precedence. The local assistant uses those budgets and prioritizes directly exportable formats among equally relevant matches.

Named platforms generate an `asset-viewer.texture_profiles` resource using the effective project texture-edge limit. Mobile and HTML5 apply Basis Universal to model maps, atlases and tile sources. Desktop uses uncompressed texture formats. Model maps keep straight alpha for color and data channels. Atlases and tile sources use Defold's premultiplied alpha. Bob applies the profile in its isolated validation build and can round to a smaller power-of-two texture to stay within the limit. The export keeps source images and model geometry byte-identical. The source budget still determines which assets enter the collection.

After importing a collection into a game project, use the profile path reported by the editor extension or CLI. Merge its scoped path settings and named profiles into the project's existing texture profile, or select the generated profile in Graphics settings. Enable texture compression when bundling a Mobile or HTML5 build. [Texture profiles](https://defold.com/manuals/texture-profiles/).

When a static Unreal model exceeds the triangle budget, the handoff checks the lower LODs recorded for the same imported mesh. It chooses the first matching-format derivative that passes the project checks and retains UVs and textures where present in the original. Explicitly selected collection members keep their own entries. The plan and manifest record the substituted file and both triangle counts. The export retains the collection member ID and applies verified material and collision bindings for the chosen LOD. Automatic mesh simplification, Unity LODGroup conversion and LOD substitution for skinned or animated models are outside this flow.

## Verify with Bob

Some Unreal models carry tangent vectors with zero or invalid length. The handoff generates replacements from verified triangle, normal and UV data where available. It preserves valid tangent values and the original model file. The collection manifest counts the repaired vertices.

Choose **Settings → Engine manager → Connect installed Defold** and select the launcher for an editor you trust. Asset Viewer verifies its built-in Bob and Java before saving it. Connect the versions you use, then pin the project to its installed version and SHA-1. An unpinned project uses the most recently connected available editor. On Windows the inventory also reads Defold's launch history, which can reveal Steam and portable installations. The connection settings are local to the app profile and shared with its CLI and editor bridge.

For a headless setup, set `ASSET_VIEWER_DEFOLD_BOB` to the absolute path of a trusted official `bob.jar`. Standalone launch configuration takes precedence over connected editors. Standalone Bob uses Java on PATH, and the JDK `jar` tool lets Asset Viewer detect glTF shader resources in that exact builder. An installed editor supplies its own Java. The selected builder compiles the export in a staging project. The manifest records the Bob version, engine SHA and build platform. The build must succeed before publication. [Bob manual](https://defold.com/manuals/bob/).

To support multiple installed versions, set `ASSET_VIEWER_DEFOLD_BOBS` to a local JSON map of up to 16 versions to absolute `.jar` paths. A project with a saved version checks the map first and otherwise uses the default builder.

```powershell
$env:ASSET_VIEWER_DEFOLD_BOBS = '{"1.14.0":"C:/Defold/1.14.0/bob.jar","1.14.1":"C:/Defold/1.14.1/bob.jar"}'
```

The export checks the selected Bob's actual version and any saved engine SHA-1. A mismatch stops the export before publishing files. Without a configured builder, the base-color export records `bob-not-run` and retains the requested target. A successful check records the requested target and the actual Bob version, engine SHA-1 and platform.

Defold 1.14.0 uses the base-color material profile. A Bob distribution with `gltf.material` and `gltf_skinned.material` enables glTF PBR, with bindings for base color, metallic and roughness, normal, occlusion and emissive. The manifest flags associated maps that could not be bound and UV transforms or material features that need review. Missing builder configuration yields `bob-not-run`. [Bob](https://defold.com/manuals/bob/) · [Defold model import](https://defold.com/manuals/importing-models/) · [PBR](https://defold.com/manuals/physically-based-rendering/).

## Optional editor commands

Install Asset Viewer with Windows Setup. Open **Settings → Engine manager → Show Defold extension**. Copy `asset_viewer.editor_script` into the Defold project and choose **Project → Reload Editor Scripts**. Choose **Edit → Asset Viewer: Configure application** and select the installed `Asset Viewer.exe`. Defold remembers that path in the user's editor preferences. **Open library** opens the Windows app. **Find resources** searches its existing local index and shows file metadata and available dependencies. Choose **Review game object import** in the metadata dialog to import a supported model, image or sound directly. Confirmation installs the object and its dependencies in a fresh resource folder. A configured Bob checks the isolated import against the editor build. Without Bob the base-color profile is used and the result records `bob-not-run`. These commands use the runtime bundled with Asset Viewer and work offline.

For import, choose **Import ready game object** or **Import ready collection**. Select a published `Handoff` folder, review the project and file count, then confirm. The installer checks the plan and source hashes and generates resources under a fresh `asset-viewer-import-*/content/` folder. A selected model includes its verified dependencies. The verified PBR profile carries over when the editor's version and `editor.engine_sha1` match the successful Bob build. Other editor builds use the base-color profile. [Editor scripts](https://defold.com/manuals/editor-scripts/) · [Editor API](https://defold.com/ref/editor-lua/).

Choose **Asset Viewer: Import saved collection** in the **Edit** menu to browse collections in active Defold workspaces. Select a collection to review the ready and skipped assets, file count and destination project. The review applies the workspace's library scope and technical budgets and uses the open project's physics type. If the workspace pins a Defold build, the open editor must match it. When Bob is configured, confirmation compiles the collection in an isolated project before installation. The same review key becomes invalid if the collection or target changes. Confirming creates a fresh resource folder and preserves the bytes of `game.project`.

For development, **Configure application** also accepts the trusted checkout's `scripts/asset-viewer.mjs`. In this mode, search and import use Node on PATH, and **Open library** uses the standalone service at `http://127.0.0.1:8177` when started with `npm start`.

## CLI, automation and MCP

In **Automation**, choose **Defold auto-export folder** and save the workflow. Use an existing local folder outside asset libraries and Defold projects. For each successful indexed package, the workflow prepares and publishes Defold collections during its report step. The report shows the export paths and errors. **Retry failed jobs** can retry a failed export, including after recovering a verified result. The destination is local to the saved workflow and stays outside downloaded presets. Clear the field and save to turn off automatic export for future runs.

Select **Defold project settings** to apply an active workspace's platform, effective budget, engine build and linked project's physics type to package exports. Save the workflow again to pick up project edits. Running and retried jobs keep their own saved settings. With a pinned engine version, the workflow requires a matching Bob and reports a retryable export error if the builder is unavailable. The export uses the package's indexed library and records the selected settings and skipped assets in the handoff. The saved profile stays outside portable presets.

Turning off package import keeps the saved destination dormant. Enabling import again uses that destination for later runs.

For loose Unreal assets, select **Unreal content folder** in the workflow's format list. The selected subfolder or library root becomes a single source package. In an Unreal project, select its `Content` directory. Keep material, texture and mesh directories together and retain `.uexp`, `.ubulk` and `.uptnl` companions. A companion edit creates a new source version. The CLI format key is `unreal-content`. [Unreal Engine directory structure](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-engine-directory-structure).

For UnityFS AssetBundles, keep the generated `.manifest` and referenced bundle files beside the main bundle. The watch queue imports each covered group together using the verified paths and hashes. Replacing a companion creates a new source version. A bundle remains eligible independently when the workflow excludes its parent package or there is no verified owner of its complete dependency group.

For automatic text Prefab conversion, enable the `.unitypackage` format and **GLB**, then save the workflow with automatic runs enabled. **Без редактора** converts supported static text Prefabs directly. Selecting an installed version in **Unity для .unitypackage** uses the Unity bridge and Blender. The selected version stays in the local workflow and its run history. Both routes index the results and publish to the configured Defold folder. The run reports processing failures and lets you retry. [Unity Editor command line](https://docs.unity.com/en-us/engine/6000.0/manual/unity-editor/command-line-arguments/editor).

The Unity bridge retains the FBX import scale for Prefabs that reference FBX meshes by file ID. When the whole Prefab covers every mesh and verified texture of a static FBX, its Defold collection includes the Prefab as one object. The independent FBX and its derivatives remain in the catalog. Partial usage, independent textures, animations and rigs keep the standalone model in the collection. Reimport with the selected Unity version to regenerate earlier results. [Unity model import settings](https://docs.unity3d.com/6000.0/Documentation/Manual/FBXImporter-Model.html).

For uniquely matched Lit materials assigned to a Prefab, the importer restores supported color, metallic and roughness, normal, occlusion and emission maps from verified PNGs in the package. The indexed Prefab links to its materials and source textures. A Bob and editor build with the verified PBR profile binds the supported maps to the generated Defold model. The base-color profile binds the recovered color map. [Unity materials and texture maps](https://docs.unity.com/en-us/engine/6000.0/manual/materials-and-shaders/built-in/shader-built-in-configure-properties/standard-shader-material-parameter-metallic) · [Defold models](https://defold.com/manuals/model/).

CLI callers can set `defoldDestination` and `unityEditorVersion` alongside `enabled`, `revision` and `settings` in the JSON for `automation-set`. `automation-run` waits for the native handoff when that local destination is configured.

```text
asset-viewer engines --json
asset-viewer defold-project "C:/games/MyGame/game.project" --json
asset-viewer project-from-package IMPORT_JOB_ID --json
asset-viewer project-handoff PROJECT_ID COLLECTION_ID --destination "C:/exports" --json
asset-viewer project-handoff PROJECT_ID COLLECTION_ID --destination "C:/exports" --plan-key PLAN_KEY --json
asset-viewer automation-defold FINISHED_RUN_ID --destination "C:/exports" --json
asset-viewer defold-install "C:/exports/AssetViewer-defold-XXXXXX/Handoff" "C:/games/MyGame/game.project" --json
asset-viewer defold-import-asset ASSET_ID "C:/games/MyGame/game.project" --json
asset-viewer defold-collections --json
asset-viewer defold-import-collection PROJECT_ID COLLECTION_ID "C:/games/MyGame/game.project" --json
```

`automation-defold` prepares projects from completed package jobs. Pass `--destination` to publish collections using the run's saved Defold export settings. Set `defoldProfileProject` to the workspace ID in the `automation-set` JSON. Use an empty string to return to default export settings.

`defold-install` previews by default. Pass the returned `--plan-key` to install. Use `--asset` with an indexed asset ID for one object or omit it for a collection. Pass `--editor-version` and `--editor-sha1` on both calls to check against the handoff's Bob build.

`defold-import-asset` provides the editor search-to-import path for scripts and CLI callers. Preview the selected indexed asset with the desired editor version and SHA-1. Pass the returned `--plan-key` with the same options to install the generated object.

Use the same preview and confirmation flags with `defold-import-collection` to install a saved collection and its verified dependencies.

The local MCP server exposes `plan_defold_collection` and `export_defold_collection` only when the operator configures an existing folder via `ASSET_VIEWER_MCP_DEFOLD_EXPORT` and explicitly allows both project and library IDs. Preview yields a collection-specific key. A user-approved export creates a new folder inside the configured destination. See [MCP scopes](MCP.md).

## Reproduce the Windows demo

```powershell
node scripts/verify-defold-demo.mjs C:/path/to/bob.jar release --run
```

The verifier creates a new demo workspace, indexes authored test media, invokes the real export CLI, assembles the project, builds a Windows bundle and runs it when `--run` is provided. The scene contains textured static and skinned models, a skeleton animation, an atlas sprite, a tile source, audio and a static collider. The skinned model exercises two input weight sets. Runtime verifies movement of its animated head bone before writing `DEFOLD_ASSET_VIEWER_READY`. The project and bundle paths are printed and recorded in the workspace's `verification.json`.

The verifier also rejects a project pinned to a different engine SHA-1, checks editor import under matching and differing engine builds, and compiles the rebased collection. Set `ASSET_VIEWER_TEST_DEFOLD_FALLBACK_BOB` to another official builder to exercise per-version selection in the presence of a different default.

CI and release drafting require this compile and bundle check with official Bob 1.14.0 and 1.14.1. The workflow verifies SHA-256 against the published release digests and uploads the demo verification reports. Use `--run` on a Windows desktop to include the engine runtime check. [Defold 1.14.0](https://github.com/defold/defold/releases/tag/1.14.0) · [Defold 1.14.1](https://github.com/defold/defold/releases/tag/1.14.1).

With `ASSET_VIEWER_DEFOLD_BOB` configured on Windows, set `ASSET_VIEWER_TEST_DEFOLD=1` and run `node --test test/defold-native-collision.test.mjs` to verify the Unreal collision flow. The test imports a generated IoStore fixture, publishes the collection through a saved automation, installs the resulting model into an isolated Defold project, and runs four engine raycasts. Set `ASSET_VIEWER_TEST_PACKAGED_DIR` to the unpacked Windows build to test its bundled CLI and decoder.

Use `ASSET_VIEWER_TEST_UNITY_COLLISION=1` with the same command to run the Unity AssetBundle case. It builds the fixture in the installed Unity Editor. `ASSET_VIEWER_TEST_UNITY_COLLISION_BUNDLE` accepts a bundle previously built by that fixture.

On Windows with Unity 6 and Blender, set `ASSET_VIEWER_TEST_NATIVE_UNITY=1` and `ASSET_VIEWER_TEST_DEFOLD_PREFAB=1`, configure `ASSET_VIEWER_DEFOLD_BOB` and run `node --test test/unity-bridge.test.mjs`. The test authors a text Prefab in Unity, imports the resulting package with the isolated editor bridge, verifies its recovered texture and native object, and runs collider raycasts in the bundled Defold game.

With Unity 6 available for creating the test package, set `ASSET_VIEWER_TEST_TEXT_PREFAB=1` and run `node --test test/unity-bridge.test.mjs` with `ASSET_VIEWER_DEFOLD_BOB` configured. The automated import uses the direct recipe. The test verifies the source texture links and embedded PNGs, installs the collection in an isolated Defold project and launches the Bob-built game to check the assigned texture resources and colliders. The synthetic test in `test/unity-text-prefab.test.mjs` checks diagnostic reports for a missing collider subasset and a missing material map.

On Windows with Unity 6, Blender and `ASSET_VIEWER_DEFOLD_BOB`, set `ASSET_VIEWER_TEST_UNITY_REMAP=1` and run `node --test test/unity-model-remap-native.test.mjs`. The test authors a real FBX remap, runs the watcher, verifies the linked catalog assets and installs the collection in a scratch Defold project. The game verifies the installed texture resources for the builder's PBR or base-color profile.

With the same tools, set `ASSET_VIEWER_TEST_FBX_PREFABS=1` and run `node --test test/unity-fbx-prefab-native.test.mjs`. The watched Unity package contains one Prefab that uses a scaled FBX and another that uses only part of a multi-mesh FBX. The test verifies the resulting collection, checks the imported PNG bindings and casts rays against the scaled collision hull in the bundled Windows game.

Set `ASSET_VIEWER_TEST_NESTED_PREFABS=1` and run `node --test test/unity-nested-prefab-native.test.mjs` with an installed Unity 6 editor and the official Bob archive. Unity authors the fixture, then the watcher uses direct conversion. The test checks the nested material assignment, the variant scale and raycasts against both nested instances in Defold.

Set `ASSET_VIEWER_TEST_SKINNED_PREFABS=1` and run `node --test test/unity-skinned-prefab-native.test.mjs` with the same tools. The watcher converts a Unity-authored package with one legacy clip. The probe compares the animated bone's position and rotation with the authored curve and checks the installed model's color texture.
