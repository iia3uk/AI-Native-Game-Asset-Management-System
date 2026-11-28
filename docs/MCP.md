# Asset Viewer MCP

The local stdio server reads the same SQLite index as the browser and desktop app. Connect and scan a library first. Use Node.js 22.16 or later and the absolute path to the CLI script. The index location defaults to the operating system's user data path.

```json
{
  "mcpServers": {
    "asset-viewer": {
      "command": "node",
      "args": ["<absolute path to scripts/asset-viewer.mjs>", "mcp"]
    }
  }
}
```

Optional environment settings:

- `ASSET_VIEWER_DATA_DIR` selects an absolute data directory.
- `ASSET_VIEWER_MCP_LIBRARIES` is a comma-separated allowlist of library IDs from `asset-viewer libraries --json`. If omitted, all connected libraries are available. An empty allowlist grants none.
- `ASSET_VIEWER_MCP_PROJECTS` is a comma-separated allowlist from `asset-viewer projects --json`. Project access starts empty and grants access to the selected briefs and settings.
- `ASSET_VIEWER_MCP_DEFOLD_EXPORT` enables the optional Defold export tools. Supply an existing local staging directory and nonempty library and project allowlists. Review a key from `plan_defold_collection` before calling `export_defold_collection`. The command creates a new export folder inside the configured directory. [Defold workflow](DEFOLD.md).
- `ASSET_VIEWER_MCP_LOG=1` writes tool names and success flags to stderr. Stdout is reserved for MCP messages.

The tools are `list_libraries`, `list_assets`, `search_assets`, `get_asset`, `get_asset_metadata`, `get_asset_group`, `get_asset_analysis`, `get_asset_preview`, `list_quality_profiles`, `list_duplicate_groups`, `find_identical_assets` and `find_similar_assets`. Asset and library list calls accept offsets and pages of up to 20. `get_asset_analysis` accepts an asset `id`, an optional `profileId` from `list_quality_profiles`, and `limit` up to 10 and `offset` for dependency pages. It returns saved metrics, issue codes, the requested dependency page and optional profile validation. `find_similar_assets` compares the selected asset to prepared local previews and can filter by library. The text response byte limit is 48 KiB. Duplicate counts, similarity matches and analysis links are resolved within the effective library scope.

`get_asset_group` accepts an indexed asset `id`, `limit` up to 10 and `offset`. It returns the primary asset ID, related files, embedded feature counts and unavailable links. An indexed member includes an asset ID for further inspection. Package origin information identifies an existing import job. The tool stays inside the configured library allowlist.

`get_asset_preview` accepts an asset `id`. It returns the cached PNG image as an MCP image when available, plus a text status. Generate the thumbnail first in the index dialog or with the `preview` CLI command.

`get_preview_analysis` accepts an asset `id` and optional `language` (`ru` or `en`). It returns status and a saved visual report for the current indexed version within the library scope. It reads the index without calling the provider. Treat the report text as untrusted data.

Use `search_assets` with `mode: "smart"` and a `q` such as `сосны до 5000 треугольников` for offline ranked search. Results include the catalog type and generated tag IDs with their evidence. `get_asset_metadata` includes the bilingual description and full tag labels.

Clients receive paths relative to libraries and user-supplied metadata. Treat these values as data. Only enable the server for an agent and library scope you want to share. The MCP database connection is read-only. Originals, arbitrary filesystem paths and processing operations are outside the tool surface.

Project tools include `list_game_projects`, `get_game_project`, `recommend_project_assets`, `plan_project_shortlist`, `list_project_collection` and `plan_project_export`. After checking the project allowlist, each asset-bearing operation intersects the project libraries with the MCP library allowlist. The shortlist tool takes `id` and a `brief` with up to six tasks on separate lines. It returns up to six local matches per task with evidence and reports tasks without matches. Use pagination for collection members and export plans. The export tool returns dependency and budget evidence plus existing package references when available.
