# Roadmap

The sections describe planned increments. See [STATUS.md](STATUS.md) for shipped work.

## Product and Beta priorities

1. Prioritize Defold as the output engine. Maintain Unity and Unreal as package sources and keep engine adapters independent of Asset Core. Extend verified package-to-project workflows for animated assets and measure deformation after the four-influence reduction on more rigs.
2. Extend shortlist measurements to varied real libraries and broad queries. Keep report provenance and technical budgets visible. The [synthetic baseline](BENCHMARKS.md#defold-shortlist) covers 25,000 assets and saved visual reports.
3. Continue Windows beta acceptance across the catalog, viewer, importer, Defold export and desktop dialogs in Russian and English. Keep one-sided meshes and linked texture navigation in desktop verification. Verify composition across more varied import packages and folder layouts.
4. Expand direct Unity Prefab conversion to verified imported mesh references, variable skin weights, Animator controllers and structural overrides of nested instances. The direct text Mesh path restores supported Lit maps, static nested Prefabs and variants, fixed-influence text skins and referenced legacy transform clips. The optional Unity bridge resolves authored FBX mesh IDs and verifies aggregate mesh coverage for static Prefabs. Extend Defold coverage for MeshColliders from Unity binary packages, uncooked Unreal and UE5 Chaos triangle collision, animated LODs, package-specific shaders and on-device validation. Verify grouped Unreal content exports across more supported source packages and platform budgets.
5. Run the Windows lifecycle gate on a fresh CI runner and finish performance and documentation checks for the public Beta.

## Stabilization priorities

1. Protect active projects and retain native originals throughout import and export. Expose recovery details from the operation journal and establish the conditions for a separate archive-backed cleanup action.
2. Require self-contained Unity and Unreal worker checks in CI. Keep game-editor integration tests independent from decoder validation.
3. Require Windows packaging and offline application smoke checks before releases.
4. Keep the Windows preview publication regression in the default suite. Verify replacement while readers hold a cache file and verify cancellation before retry.
5. Keep the Windows IoStore regression for repeated imports across Blender installations. Verify one published output and byte-identical source partitions.

- **Viewer:** hardening, visual regression checks, procedural sample library and Windows installer.
- **Manager:** SQLite libraries, incremental scans, search, backups, metadata, collections and duplicates.
- **Automation:** directory watching, durable jobs, previews, managed caches, quality profiles, asset metadata conditions and reusable JSON presets.
- **Intelligence:** deterministic classification, optional providers, reviewable suggestions and hybrid search.
- **Agent integration:** CLI and read-only MCP over stdio, with controlled writes introduced separately.
- **Pipeline:** staged export plans, dependency manifests, project profiles and engine adapters.
- **Release readiness:** packaging, CI, documentation, offline smoke tests, cross-platform validation and an owner-approved release policy.

## Package extraction and conversion

1. Extract Unity package originals with dependency reports and a searchable library.
2. Discover installed Unity and Unreal versions and configured Blender.
3. Export model and texture batches with provenance and separate viewer derivatives.
4. Add a Unity Editor bridge with trusted code and allowlisted project inputs.
5. Add an Unreal Editor bridge and an independent cooked-asset worker.
6. Add independent Unity bundle decoding, material reconstruction and automated imports in opted-in folders.
