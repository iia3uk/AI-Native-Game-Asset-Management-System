# Asset Viewer

Asset Viewer is a local-first library for game models, textures, animation and audio. Preview files, search a persistent SQLite catalog, and turn supported Unity and Unreal assets into native Defold resources. Browsing, indexing and offline search work without an AI account.

[Windows x64 Beta](https://github.com/iia3uk/AI-Native-Game-Asset-Management-System/releases/tag/v0.1.2) · [Русская версия](README.ru.md) · [User guide](docs/USER_GUIDE.md) · [Defold pipeline](docs/DEFOLD.md) · [Format matrix](docs/SUPPORTED_FORMATS.md)

## Demo video

The Windows app previews an animated cabin, searches a local library, imports a Unity package and publishes a native Defold collection.

https://github.com/user-attachments/assets/8a589e35-a361-4a91-b7b8-0b8d8baaba21

[Download the 31-second MP4](https://github.com/iia3uk/AI-Native-Game-Asset-Management-System/releases/download/v0.1.0/Asset-Viewer-Demo.mp4)

## Quick start

1. On the [0.1.2 Beta release page](https://github.com/iia3uk/AI-Native-Game-Asset-Management-System/releases/tag/v0.1.2), download **Setup** to install or update the app for your Windows account, or **Portable** to launch directly. Use the included `SHA256SUMS.txt` to check the download. Setup enables **Settings → Updates** for future releases.
2. Open **Demo library** to try the included sample assets. Orbit with the mouse, zoom with the wheel and press **Play** on an animated model. Select an audio file from your own library to use the player and **Loop**.
3. Use **Local folders** to browse an existing folder. Use **Asset Index → Connect and scan** when you want persistent search, tags, notes and analysis. Drag a folder from File Explorer or choose its path.
4. In **Asset Index → Import Unity and Unreal packages**, choose a supported file or folder and select **Inspect**. Review the plan, leave **GLB** selected for Defold, then select **Process and add to asset library**. Use the finished job's report to check recovered files and unresolved dependencies.
5. Connect a Defold builder in **Settings → Engine manager** if you want Bob to validate the export. Select **Prepare Defold collection** in the completed import, then open **Projects → Prepare files for the engine**. Choose a staging folder, select **Review collection export**, then **Export to Defold**. Import the generated game objects or collection after reviewing the plan in the optional editor extension.

[Prepare a Defold project and connect Bob](docs/DEFOLD.md) · [Walk through package import](docs/USER_GUIDE.md#import-a-unity-package)

## What each workspace does

- **Overview and Queue** show connected libraries and job status. Select a scan, import or preview job to inspect its progress, retry it or cancel it where available. [Processing queue](docs/USER_GUIDE.md#monitor-the-processing-queue)
- **Local folders, Demo library and Fab** open files in the viewer. The separate Fab tab reads an optional local catalog. [Preview controls](docs/USER_GUIDE.md#preview-an-asset)
- **Index and Duplicates** search filenames, metadata and saved technical measurements. Open **Asset composition** to follow verified model, material, texture, skeleton and animation links. Find identical files, geometry matches and visually similar thumbnails. [Index and search](docs/USER_GUIDE.md#connect-and-search-a-library) · [Similarity](docs/USER_GUIDE.md#find-duplicate-and-similar-assets)
- **Projects and Asset Assistant** keep game briefs, platform budgets and saved collections. The assistant finds local candidates, explains its matches and shows which tasks still need assets. [Plan a game project](docs/USER_GUIDE.md#plan-a-game-project)
- **Automation** runs saved library rules on a schedule or when files change. Rules can import packages, prepare previews, report duplicates and stage Defold collections. [Configure a rule](docs/USER_GUIDE.md#automate-a-library)
- **Settings** manages AI providers, engine tools and diagnostics. Connect an installed Defold builder or choose the Unreal Editor executable manually. Run a SQLite integrity check or create a backup. Embeddings and visual analysis are opt-in. Each external thumbnail analysis prompts for confirmation. [Settings and diagnostics](docs/USER_GUIDE.md#check-the-profile-and-engine-tools) · [AI preview analysis](docs/USER_GUIDE.md#optional-ai-preview-analysis)

## Run from source

Use Node.js 22.16 or later.

```sh
npm ci
npm start
```

Open [Asset Viewer](http://127.0.0.1:8177/). Russian and English are available from the language selector in **Overview**, **Asset Index**, **Projects** or **Settings**.

Select a connected library and turn on **Следить за папкой** to pick up file changes automatically while Asset Viewer is open.
Open **Импорт пакетов Unity и Unreal** to inspect a package and index its supported assets. GLB is selected by default for Defold exports and previews. Direct Unity import converts supported static text Prefabs, including nested instances and variants, with linked geometry, Lit textures and static colliders. [Supported Unity Prefabs](docs/DEFOLD.md#from-a-package-to-game-objects).
Open **Технический анализ** in an indexed file's details to inspect supported model metrics and their texture or buffer dependencies.
Use **Проверка по профилю** to compare those measurements with editable project budgets.
Use **Создать миниатюру** in an indexed model card to render a local PNG in the background. The index dialog shows thumbnail cache usage and can clear it.

Use `npm run desktop` for the Electron app. Use `npm run build:windows` to create a Windows x64 installer and portable executable with bundled Node.js. See [BUILD.md](docs/BUILD.md).

## Capabilities

- Interactive 3D review, wireframe, lighting, parts, animation controls, thumbnails and texture overrides.
- Direct browsing of local folders and optional local Fab catalogs with their existing review and classification settings.
- Persistent indexing, SHA-256 duplicate detection, incremental scans and version history. Background scans report progress and support cancellation and retry. Search results open in the existing viewer.
- Indexed tags, categories, notes, review decisions and license text.
- Offline classification and ranked search with English and Russian terms and measured triangle budgets. File cards show how suggested tags were inferred.
- Related asset cards connect models, textures, materials, skeletons, animation, LODs and collisions where verified file or import evidence is available.
- JSON CLI commands for asset search, export, scans, backups and diagnostics. The local [MCP server](docs/MCP.md) exposes paginated metadata and an optional scoped Defold export.

Blender is optional. The viewer uses it to prepare GLB previews for BLEND, USD and Alembic. See the [user guide](docs/USER_GUIDE.md) for formats and settings.

## Develop

```sh
npm run check
npm test
npm run benchmark
npm run cli -- --help
```

## Repository layout

- [`public/`](public/) and [`desktop/`](desktop/) contain the browser interface and the Electron shell, including Windows file pickers.
- [`core/index/`](core/index/), [`core/catalog/`](core/catalog/) and [`core/library/`](core/library/) handle SQLite, search, project collections and source libraries.
- [`core/packages/`](core/packages/), [`core/conversion/`](core/conversion/) and [`core/materials/`](core/materials/) inspect inputs and recover asset files and material bindings.
- [`core/engines/`](core/engines/) contains the engine adapters and Defold resource generation. The editor extension lives in [`integrations/defold/`](integrations/defold/).
- [`core/processing/`](core/processing/) and [`core/thumbnails/`](core/thumbnails/) run background jobs, automation and preview rendering.
- [`scripts/`](scripts/) contains the CLI, MCP server and build tasks. The [`test/`](test/) and [`examples/`](examples/) folders contain fixtures, verification workflows and the Defold demo.

[Architecture](docs/ARCHITECTURE.md) · [Local API](docs/API.md) · [CLI and MCP](docs/MCP.md) · [Release notes](docs/RELEASE_NOTES.md) · [Development status](docs/STATUS.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## License

Asset Viewer project code and documentation are licensed under MIT. Bundled dependencies carry their own license notices. [MIT License](LICENSE)
