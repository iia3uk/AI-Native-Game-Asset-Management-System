# Asset Viewer

**Asset Viewer — the first desktop application of the AI-Native Game Asset Management System.** It previews 3D models and textures, connects local game asset folders, and builds a searchable SQLite index. The web and desktop versions work with local data and require no AI account or cloud service.

The optional embedding search combines catalog matches with semantic similarity from a local or external OpenAI-compatible model. Indexing starts on request for a selected library. [Provider setup](docs/USER_GUIDE.md#optional-embedding-search).

An optional visual provider can describe a verified model or texture thumbnail, suggest tags and save a report in the file card. Each external request requires confirmation. [Visual analysis setup](docs/USER_GUIDE.md#optional-ai-preview-analysis).

The processing queue tracks scans, package imports and thumbnail jobs in one place. It supports live status, filters and job controls. [Processing queue](docs/USER_GUIDE.md#monitor-the-processing-queue).

Overview summarizes indexed files, connected libraries, recent jobs and automation runs. Select a row to open its workspace. [Overview and search](docs/USER_GUIDE.md#connect-and-search-a-library).

Settings manage AI provider endpoints. Diagnostics checks the profile and SQLite index, creates backups and lists detected editors and decoder executables. [Settings and diagnostics](docs/USER_GUIDE.md#check-the-profile-and-engine-tools).

The library compares local previews, groups normalized geometry matches and identifies byte-identical files. [Similarity and duplicate search](docs/USER_GUIDE.md#find-duplicate-and-similar-assets).

Library automation can run after file changes or on an interval. It scans and classifies assets, imports selected package formats into managed storage, prepares previews and reports duplicate groups. [Automation setup](docs/USER_GUIDE.md#automate-a-library).

Game projects save design briefs and technical budgets. Asset Assistant finds local matches for several tasks and optionally matches details in saved visual reports. It shows remaining gaps and opens reports alongside candidates. Save selected files into collections with export plans. [Project workflow](docs/USER_GUIDE.md#plan-a-game-project).

Defold is the primary engine target. Prepare native objects and collections from indexed Unity and Unreal outputs, including verified 3D colliders from supported binary imports. Saved workflows can process archives and grouped Unreal folders, then publish collections using a Defold workspace's platform, budget and engine version. Check the export with Bob and import it with the optional editor extension. The extension can search the local catalog and import a selected resource or saved collection directly after review. [Defold pipeline](docs/DEFOLD.md).

[Русский README](README.ru.md) · [User guide](docs/USER_GUIDE.md) · [Format matrix](docs/SUPPORTED_FORMATS.md) · [Release notes](docs/RELEASE_NOTES.md) · [Development status](docs/STATUS.md)

![Asset Viewer with the procedural woodland cabin demo](docs/screenshots/demo.png)

## Run from source

Use Node.js 22.16 or later.

```sh
npm ci
npm start
```

Open [Asset Viewer](http://127.0.0.1:8177/). Choose **Демобиблиотека** for the included procedural demo. Choose **Индекс** and enter an absolute folder path to create a persistent library, scan files, and search by name, path, format, or saved metadata. The current viewer interface is in Russian.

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

[Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Security](SECURITY.md) · [Roadmap](docs/ROADMAP.md) · [Contributing](CONTRIBUTING.md)
