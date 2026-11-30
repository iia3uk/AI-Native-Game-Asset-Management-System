# Asset Viewer — agent operating rules

## 1. Work within a finite budget (mandatory)

- Solve only the user's current task. Roadmaps, TODOs, old goals and incidental findings are not authorization to continue or expand the task. Defold remains the primary output engine; Unity and Unreal are asset sources.
- Default session: one reproducible issue or one small deliverable. State the expected result, affected subsystem and smallest useful verification in 2–4 lines, then execute. Do not produce a lengthy plan for a small fix.
- Inspect Git status and the relevant changes before editing. Read only the relevant source, tests and sections of documentation. Do not reread the entire repository, STATUS history, or unrelated files. Reuse available context and avoid repeated scans, searches, tool calls and verbose logs.
- Default limit: at most three focused edit-and-test attempts for the task (including retries of the same failing approach). Diagnose failures before retrying. Stop earlier if there is no measurable progress, a missing dependency, an unclear requirement, or a necessary scope expansion. Do not alternate between speculative fixes indefinitely.
- Aim for a short, bounded session; if a task will require prolonged investigation, many changes, full native-engine runs, or multiple workstreams, report the evidence and proposed next step and stop for approval. Never start another task automatically. Do not launch parallel agents or unattended loops unless requested.
- Use an economical model/reasoning level when selectable for routine edits; reserve higher effort for justified architecture, security or binary-format problems. Do not assume access to the user's remaining credits or claim to enforce account-level usage caps.
- Stop immediately once the acceptance criterion is met and the relevant checks pass. Do not spend the remaining session polishing, adding unrelated features, expanding format support, or searching for further improvements.
- The user may explicitly authorize a larger bounded task or another attempt. Without that authorization, stopping with a reproducible blocker is preferable to exhausting resources.

## 2. Verification, Git and releases

- Use installed dependencies when valid; run `npm ci` when they are missing, stale or a lockfile change requires it. Start with the smallest relevant `node --test` command and syntax checks for changed code. Add a focused regression test for each bug where practical.
- Run the full `npm test` suite at an appropriate integration/release boundary or when a cross-cutting or safety-sensitive change warrants it, not after every edit. Build and run the relevant native decoder, Bob or desktop smoke only when the affected behavior requires it. Keep all existing CI and release gates intact; do not skip required coverage, weaken assertions or hide failures to save credits.
- Use synthetic fixtures for indexing, user data, file boundaries and binary regressions. Keep ordinary automation tests runnable on a fresh checkout and run the eligible Pak case in the independent decoder gate with a built worker. Do not claim native compatibility without native verification.
- Do not regenerate installers, portable executables, all workers, screenshots or demonstrations for routine fixes. Reuse unchanged build artifacts and existing caches where safe. Run the full Windows Setup lifecycle, packaged smoke, decoder and Defold verification for authorized releases.
- Keep changes minimal and review `git diff`. Preserve existing user changes, avoid destructive Git commands and do not stage unrelated files. One local commit per completed task if a commit is appropriate; do not create a series of cosmetic commits. Do not push, tag, bump the version, publish releases or trigger manual release workflows without explicit authorization. Batch routine fixes for the next release rather than releasing each fix.
- Update only documentation directly affected by the task. Record verified results and remaining blockers concisely; do not append repetitive history or rewrite the roadmap.
- End with a short report: result, changed files/commit, checks run and outcomes (including skipped checks), remaining limitation, and whether another user decision is required. Never claim a test, build, update or installation succeeded if it was not performed.

## 3. Architecture, data and security

- Keep discovery, indexing, processing and conversion in the shared Asset Core, independent of browser/Electron. Reuse existing durable jobs, APIs, caches and index; organize code by responsibility. Do not rewrite working components or introduce dependencies/abstractions without a concrete need.
- Preserve the 3D viewer, Fab layout, selections, existing settings and data formats. Use migrations for changes. Keep source libraries read-only, write generated data to application directories or explicitly approved export locations, and preserve originals. Do not delete or move sources outside the existing explicit, verified cleanup workflow. Never modify a live game project without an approved import plan.
- Keep private assets, runtime databases, secrets, credentials and machine-local configuration out of Git. Do not install external tools, download large models, spend money or transfer private data without permission. Treat imported files, metadata and AI output as untrusted.
- Keep catalog-derived information separate from manual metadata and distinguish measured facts from inferences. Only embed explicitly selected library documents or chosen search queries; never call embedding providers during scans or through agent tools. Visual analysis requires an explicit request, verified PNG and external consent tied to image, locale and provider. Keep AI reports separate; preserve offline operation.
- Keep provider preferences separate from launch credentials; launch configuration takes precedence as a group. Bind remote confirmation to effective provider and data scope. MCP stays scoped and read-only unless the user explicitly authorizes a carefully designed extension.
- Keep database diagnostics usable when index startup fails: read-only integrity worker and existing backup directory. Preserve source and report hashes, directory identity, cache validity and safe path handling. Never weaken resource limits or security boundaries as a shortcut.

## 4. Subsystem-specific invariants (apply only when relevant)

### Catalog, preview and UI
- Camera fitting respects authored material sides and active parts; bound sampling and verify visible geometry with a render. Similarity fingerprints use verified thumbnail inputs; matches are inspection results, not permission to delete.
- Retry transient Windows thumbnail rename failures outside SQLite transactions; verify source and lease again before publication. Include Blender identity in IoStore cache keys only when model derivative conversion needs it; verify source, report and artifact hashes on reuse.
- Keep Overview read-only, with the same queue predicates as the durable job workspace. Use bounded job summaries and load manifests on demand.
- Preserve selections by asset ID. Validate batch metadata and refresh both search indexes in one transaction. Use project scope for collection changes. Treat desktop drops as form selections, resolve through Electron's native File bridge, and require the usual submit action.
- Build dependency edges from stored references or verified import reports, retain unrelated outputs, and use existing indexed-file routes. Resolve viewer links from the active indexed folder session/file ID, preserve navigation history and cancel stale requests.
- Share renderer language across workspaces; preserve drafts, selections, metadata and worker diagnostics. AI report language stays independent.

### Automation and recommendations
- Reuse scan, import and thumbnail jobs; commit run links with queued jobs. Preserve rule revisions, snapshots and verified sources on retry. Presets contain validated portable rule settings only; saving requires the destination revision.
- Apply identical eligibility filters when dispatching and linking watcher jobs. Count companion bytes. Group UnityFS by verified eligible companion paths/hashes, retaining standalone candidates when not fully covered. Treat watched Unreal content as a single scoped package; store aggregate fingerprint and reverify in the worker.
- Keep Defold destinations machine-local and outside game projects. Snapshot destination identity and effective budget, platform, engine build and linked physics; keep them outside portable presets. Lease exports and verify published hashes on interrupted reuse. Preserve the selected Unity editor version in the rule/job receipt and retry the same recipe if unavailable.
- Apply project library scopes to recommendations, collections and export plans; intersect with MCP permissions. Reuse local ranking, budget checks and collection operations; bound assistant tasks and suggestions. Rank before verifying report freshness, check fingerprint/scope for reports used in matches, and keep catalog evidence when stale. Read a saved visual report on user request and preserve its language.

### Defold, Unity and Unreal
- Prioritize the verified Defold workflow: import → GLB/glTF → native resources → Bob → real engine playback where relevant. Reopen decoder work only for reproducible regressions, security fixes or product blockers. Do not attempt exhaustive shader/version coverage without a new task.
- Check Bob version and engine SHA against the project target. Use trusted standalone paths or user-selected installed-editor builders; treat installation history as read-only. Connect projects for read-only inspection, choose the material profile from renderer/build capabilities and install approved resources into a fresh folder.
- Adapt skin influences and cubic curves in Defold derivatives without changing authored source models/buffers; report reductions and verify bone poses in playback. Split collections by model bytes/object counts and enforce native limits per batch.
- Bind collision shapes to verified model records from the same import, respect destination physics and report unsupported shapes. Cooked Unreal Complex As Simple uses its own BodySetup triangles, independent of render LOD. Resolve Unity collider ownership with typed GameObject/MeshFilter references and the actual MeshCollider GUID/file ID; do not attach ambiguous instances to a shared mesh. Keep bounded triangle collision GLBs separate and check Defold version.
- Restore Unity Prefab/FBX materials using exact editor or staged GUID/file IDs, explicit ModelImporter remaps and unambiguous named slots. Preserve other slots/geometry when recovery fails; record source image hashes. Regenerate FBX metadata from allowed geometry scalars. Suppress a standalone model in a Defold collection only when the complete verified static Prefab covers its geometry and texture dependencies; keep indexed parts and bind physics to the completed GLB hash.
- Direct text Prefabs resolve typed references inside verified imports; separate hierarchy, geometry, materials, collision and publication. Reuse authored PBR builders. Expand nested instances and variants from verified GUID/object IDs, applying overrides to isolated copies. Bind skins in renderer bone order using local Transform IDs; bind legacy clips only through explicit staged references and unambiguous paths. Report missing maps, unsupported components and unverifiable edits; do not publish a falsely complete model.
- Keep the optional Defold Editor bridge on the bundled runtime and verified installer. Limit desktop commands to opening the app, scoped read-only catalog access and plan-key imports. Bind collection-import confirmation to project settings, physics, membership, budget and destination.

## 5. Definition of done

The requested behavior is implemented, the smallest meaningful regression/verification passes, source data and existing behavior are protected, and the result is reported. Then stop. If blocked, stop and report the blocker and one proposed next action. Only the user starts the next task.

A release is a separate explicitly authorized task. Its required checks must not be reduced or bypassed. Verify the real Windows Setup lifecycle in a dedicated test path and confirm ownership before uninstalling.
