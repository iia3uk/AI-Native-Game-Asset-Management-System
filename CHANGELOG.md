# Changelog

## 0.1.6

- Allow Unreal material parameter collections as dependencies when exporting meshes. Previously imported packages are reprocessed with the corrected bridge.

## 0.1.5

- Fixed Fab glTF previews that reference separate geometry buffers and textures within the same unpacked pack.

## 0.1.0 development

- Hardened HTTP file access, Fab selection writes and Blender process scheduling.
- Added the opt-in procedural demonstration library and repeatable synthetic fixtures.
- Added SQLite libraries, incremental scanning, version history, metadata and search.
- Added durable scan jobs with progress, cancellation and retry.
- Added opt-in folder watching, event coalescing and incremental reconciliation on startup and periodically.
- Added persistent technical inspection and local dependencies for glTF 2.0, GLB, VRM and OBJ/MTL, plus image dimensions from supported headers.
- Added editable quality profiles and per-check explanations in the index, CLI and read-only MCP.
- Added durable background PNG thumbnails for indexed model geometry, a bounded thumbnail cache and preview access through the CLI and MCP.
- Added a CLI, local read-only MCP tools, Electron desktop shell and Windows build targets.
- Added CI jobs and a tag-triggered draft release workflow.
