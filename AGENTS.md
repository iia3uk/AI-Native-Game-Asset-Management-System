# Asset Viewer development

- Read `docs/STATUS.md` and the relevant architecture and security docs before changing a subsystem.
- Use `npm ci` and `npm test`. Add synthetic regression fixtures for changes to indexing, user data, or file-access boundaries.
- Preserve the original 3D viewer, Fab layout, selections and existing browser settings across compatible changes.
- Keep file discovery, indexing and processing independent of the browser and desktop shell. Use the same core from each interface.
- Organize core code by responsibility. Keep archive handling, engine-specific adapters, conversion, index and UI components in their own directories as they are added.
- Treat the selected library root as a read-only asset boundary. Use application directories for generated data.
- Keep runtime databases, secrets, machine-local configuration and private assets out of Git.
- Prioritize the indexed library, offline search, automation and the Windows Beta workflow. Reopen decoder work for regressions, security fixes and product blockers.
- Keep generated catalog data separate from manual metadata. Identify measured facts and filename-based inferences. Use opt-in provider calls and explicit asset-sharing authorization.
- Keep embedding requests out of scans and agent tools. Only send the chosen search query or the generated document for an explicitly selected library.
- Keep similarity fingerprints tied to verified thumbnail inputs. Treat matches as inspection results and keep source cleanup in its existing confirmed workflow.
- Run visual AI only from an explicit request. Send the verified PNG and require consent bound to that image, locale and provider for external endpoints. Keep visual reports separate from source metadata and agent tools read-only.
- Reuse scan, import and thumbnail jobs for automation. Commit run links with queued jobs and retain source verification on retries.
- Keep the processing queue workspace on the existing durable job records and actions. Use a bounded summary for job lists and open individual manifests on demand.
- Keep AI endpoint preferences separate from launch credentials. A launch configuration takes precedence as a group. Bind remote browser confirmation to the effective provider and selected data scope.
- Keep database diagnostics available when normal index startup fails. Run integrity checks with a read-only worker and place user-requested backups in the existing application backup directory.
- Apply project library scopes to recommendations, collections and export plans. Intersect them with MCP permissions and keep project write operations local.
- Update status and docs with each tested milestone. Commit locally. Publishing, creating release tags and external transfers require specific authorization.
