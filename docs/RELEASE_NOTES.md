# Asset Viewer 0.1.8 Beta

- The Unreal importer enables the installed engine's Interchange plugins when available, allowing supported assets that depend on their engine modules to be processed. An isolated Unreal 5.8 probe exported 14 previously blocked meshes. Texture export and full material recovery were not verified by that probe.
- Installed copies can check for updates under **Settings → Updates**. Locally prepared Fab assets are not included in this release.

# Asset Viewer 0.1.7 Beta

- Unreal import recognizes built-in physics materials and runtime virtual textures as dependencies, enabling supported meshes that reference them to be processed. Unsupported material graphs still require reconstruction.

# Asset Viewer 0.1.6 Beta

- Unreal mesh import now accepts material parameter collections as dependencies. A selection of Stylized Tree meshes was converted with Unreal Engine 5.8; their source textures still need additional material reconstruction.

## Asset Viewer 0.1.5 Beta

- Fixed Fab glTF previews with external geometry buffers and textures. The Flying Fantasy Town tomato model was checked in the viewer.
- The fallback stays within the selected Fab pack and does not load resources from another origin.
- The Unreal pack processing action is visible beside the selected file, and external level actors are identified when they cannot be previewed.

Installed copies can check for updates under **Settings → Updates**.

## Asset Viewer 0.1.4 Beta

- Fab previews support native Unreal, Blender and Substance Painter resources where the required converters and source files are available.
- Library scans continue while files are being discovered or hashed.
- Unreal preview export waits for published files before cleaning its temporary workspace.
- Defold handoff repairs invalid tangents, normals and rounded position bounds.

Installed copies can check for updates under **Settings → Updates**.

## Asset Viewer 0.1.3 Beta

- Fixed black crystal previews in StylizedCraftAssets. The viewer derives the tangent frame from UVs when a legacy Unreal mesh has invalid tangents and its linked normal map loads.
- Verified the crystal colors in studio lighting and animation playback on MoltenElemental. All 47 clips across the four elemental rigs are available.

Update an installed 0.1.2 copy from **Settings → Updates**. Windows Setup and Portable are also available below.

## Asset Viewer 0.1.2 Beta

- Windows copies installed with Setup can check GitHub Releases at startup or from **Settings → Updates**. The app asks before downloading and before restarting to install.
- The updater reuses matching installer blocks when the previous Setup is cached. It downloads the full Setup if differential download is unavailable and verifies the resulting installer against the release SHA-512.
- Local folders now play 47 recovered PSA clips across the four StylizedElementals, restore their linked textures, and show authored foliage colors on both legacy SM_Tree_2 variants with alpha cutouts intact.
- Static UE Viewer meshes with placeholder materials now identify the exported geometry and missing clips.

Install this Beta once using its new Setup to enable future update offers. The installer reuses your catalog profile. [Русская инструкция](https://github.com/iia3uk/AI-Native-Game-Asset-Management-System/blob/main/README.ru.md) · [Previous 0.1.0 release](https://github.com/iia3uk/AI-Native-Game-Asset-Management-System/releases/tag/v0.1.0)

## Changes prepared in 0.1.1

- Legacy UE Viewer skeletal meshes now play compatible PSA sidecars directly in Local folders. The four StylizedElementals expose 47 verified clips.
- Shadow Elemental retains its base color on the head and arms. Linked UE Viewer materials can show their normal and emissive maps.
- Both legacy SM_Tree_2 variants show the linked bark map and authored foliage colors while retaining the original alpha cutout.
- Static UE Viewer meshes with placeholder materials now explain why the export has no clips or effect material.

Close Asset Viewer and run the new Setup to upgrade an existing installation. Portable uses the same catalog profile when launched in place of the earlier executable. Check both downloads against `SHA256SUMS.txt`.

[Русская инструкция](https://github.com/iia3uk/AI-Native-Game-Asset-Management-System/blob/main/README.ru.md) · [Previous 0.1.0 release](https://github.com/iia3uk/AI-Native-Game-Asset-Management-System/releases/tag/v0.1.0)

## Asset Viewer 0.1.0 Beta

The first public Windows x64 Beta includes a local catalog, Unity and Unreal importers, and a Defold export workflow.

1. Download `Asset-Viewer-0.1.0-x64-Setup.exe` to install for your Windows account, or `Asset-Viewer-0.1.0-x64-Portable.exe` to run directly.
2. Check the download with `Get-FileHash -Algorithm SHA256 <file>` and compare it with the corresponding hash in `SHA256SUMS.txt`.
3. Open **Demo library**, then follow the quick start to index a folder or import a package. [Quick start](https://github.com/iia3uk/AI-Native-Game-Asset-Management-System#quick-start)

## Catalog and search

- Opening a model or fitting a part now shows the front of a one-sided mesh when the standard camera angle would show it edge-on or from behind.
- Open **Asset composition** beside an indexed 3D preview to browse its linked textures and material descriptions. A return button takes you from a linked preview back to the model.

- Connect local asset folders and browse generated models, textures, materials, animations and audio in the indexed catalog. Automatic classification adds bilingual descriptions and tags.
- Use ranked offline search, numeric triangle limits and optional OpenAI-compatible embeddings. Find byte-identical files, matching geometry and visually similar previews.
- Select files across catalog pages, edit their tags, category and review together, or send the whole selection to a project collection.
- Follow model, material and texture chains in the interactive dependency graph. Inspect related skeletons, animation clips, LODs and collisions, open linked cards and return to the source.
- Run optional visual analysis on a verified thumbnail. Each external request requires confirmation.
- Windows preview generation now waits briefly for an active reader before replacing a thumbnail. The index and AI analysis panels recheck the cache when publication finishes during a status request.

## Import and daily workflow

- Drop folders or packages from the file manager and review the selected paths before running a scan or import.
- Process supported Unity and Unreal packages with bundled self-contained decoders. The importer records recovered files, missing dependencies and partial conversion results. Selective export copies known dependencies with the selected asset.
- Schedule library workflows or run them after changes. Filter package imports by format, folder and size, and choose the conversion and preview actions. The shared processing queue tracks scans, imports and preview jobs, including paused and interrupted work.
- Apply manual category, tag and review conditions to previews and duplicate reports. Download workflow settings as a JSON preset and load it into another library's draft.
- Switch the catalog, inspector, duplicates and automation between Russian and English in the Asset Library header. The language is shared with the Unity and Unreal importer, Projects, Overview, the queue, System, Asset Assistant and the viewer. It also controls the app-provided labels in Windows folder, archive and cleanup dialogs.
- Repeat an IoStore import containing only textures, audio and other files without convertible geometry across Blender installations. The importer reuses the verified output in the same format configuration.
- Save engine and platform budgets in game projects, shortlist local matches and plan exports from named collections.
- Use **Asset Assistant** to match several game tasks offline, see the reasons and gaps, and save selected results to a project collection.
- Review saved visual reports directly in the Assistant. The matches show the Defold format status when a Defold project is selected.
- Search descriptions and tags in verified saved visual reports using an optional local filter in the Assistant, CLI and scoped MCP. The search keeps each project's library scope and budgets and identifies report-derived matches.
- Prepare a native Defold collection from a completed Unity or Unreal package, check it with the selected Bob build and import a game object or collection from the optional editor extension. [Defold workflow](DEFOLD.md).
- Open Asset Viewer and search its local index from Defold Editor. Review and import individual resources with their linked files directly from the search result.
- Browse saved Defold collections in the editor. Review ready and skipped assets and import the scoped collection directly from the catalog.
- Use Russian or English in the main navigation and game projects, including Defold setup, collection actions and export messages.
- Prepare supported nested static and skinned Unity text Prefabs directly. The Defold handoff keeps verified textures and fixed bone weights, and samples cubic motion from supported legacy clips before the Bob build.
- Choose an installed Defold version for each project. Export reports show the intended engine build and the Bob build used. A configured builder with a different version or engine SHA-1 stops publication.
- Save a staging folder in a library workflow to publish Defold collections after each indexed package import. The run reports the export path and can recover a verified collection after a restart.
- Apply a saved Defold workspace's platform, budgets and engine version to unattended package exports. A retried run uses its original settings. Byte-identical model copies in the same package entry produce a single collection member.
- Watch a loose Unreal asset folder as a single set, including companion files, and publish its Defold collections. Package collections split by model bytes and object count.
- Reuse verified glTF material links for new static Unreal collections and share byte-identical model textures within a Defold export.
- Connect installed Defold editors in the Engine manager and validate exports with their bundled Bob and Java. Windows discovery includes launch history for Steam and portable installations.
- Apply the project's texture-edge limit to the Defold build profile. Mobile and HTML5 now compress model maps with Basis Universal alongside atlases and tile sources. The Editor extension reports the imported profile path.
- Verify saved visual evidence on demand while building a shortlist. Defold model browsing prioritizes GLB and glTF before the candidate limit.
- Transfer verified Unreal box, sphere, capsule and convex colliders to their static game objects in 3D Defold handoffs. The project preview and automation report include collision coverage.
- Preserve the authored triangle mesh from supported cooked UE4 PhysX BodySetup records in **Use Complex Collision As Simple** mode. Defold 1.13.2 or later receives a static mesh collider.
- Transfer box, sphere and capsule colliders from supported binary Unity imports. The export marks meshes that different GameObjects use with conflicting shapes.
- Import a text Unity Prefab with the optional Unity and Blender bridge. The Defold collection uses the complete object with recovered Lit material maps and supported static colliders. Separate model parts and source textures stay available in the catalog.
- Convert supported static Unity text Prefabs to Defold objects without Unity or Blender. The direct path handles uncompressed text Mesh assets, supported Lit PBR maps and static 3D colliders. The import report identifies missing or unsupported maps.
- Restore explicitly assigned Unity FBX materials in the Blender-converted GLB. Defold collection preparation uses the recovered image dependencies, and the catalog keeps the original material and maps available.
- Preserve static Prefab MeshColliders as convex hulls or native Defold 3D triangle colliders. Triangle colliders require Defold 1.13.2 or later.
- Choose an installed Unity version for watched .unitypackage files. The workflow converts new Prefabs through the editor and publishes to a saved Defold export folder.
- Preserve FBX import scale in Unity Prefabs. Automatic Defold collections use the complete Prefab when it covers the standalone FBX geometry and verified textures. The separate model stays available in the catalog.
- Use a verified lower LOD for a static Unreal mesh when the imported model exceeds the Defold project's triangle budget. The plan records the selected model and triangle counts.
- Configure AI providers, check the SQLite index, back it up and discover local editors and decoders from **Settings**.
- Discover Unreal installations recorded in Epic Games Launcher manifests. On Windows, choose an existing `UnrealEditor.exe` or `UnrealEditor-Cmd.exe` from **Settings → Engine manager** to save a manual path.
- Use **Overview** to open a connected library, inspect a recent job or follow an automation run from one screen.

## Windows distribution

- The Windows x64 setup and portable executable include Electron, their own Node.js runtime and both independent decoders.
- Both decoders include the .NET 10.0.15 security servicing update.
- Supported engine-free imports run without installing Unity, Unreal Editor or the .NET SDK. Blender and the engine editors are optional for their respective conversion paths.
- The installer uses the current Windows account. App data stays in the profile when the app is uninstalled. [Build and installation details](BUILD.md).
- The release workflow verifies installation, in-place reinstall and catalog preservation on a separate Windows runner.
- Verify both artifacts against `SHA256SUMS.txt`. See the [format matrix](SUPPORTED_FORMATS.md) before processing an unfamiliar package.

## Coverage

The deterministic catalog operates offline. Embeddings and visual analysis use providers configured by the operator. The included demonstration library is sufficient to try 3D preview, index search and technical inspection. For deployment and feature verification status, see [Development status](STATUS.md).
