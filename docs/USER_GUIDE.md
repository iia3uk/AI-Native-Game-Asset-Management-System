# User guide

## Preview an asset

- **Blender.** Select a `.blend` file in Fab or Local folders. Asset Viewer uses an installed Blender in the background and opens a temporary GLB. Textures that are packed or can be resolved inside the selected folder are included when the exporter supports them.
- **Unreal.** Select a `.uasset` to preview supported static geometry, textures or audio. For supported Blueprints, the details panel links to the mesh assets named by the package. To process the whole Fab download in the desktop app, select **Process Unreal pack**, choose the output directory and start the existing import. Blueprint graphs and levels require Unreal.
- **Substance 3D Painter.** Select an `.spp` to inspect its stored mesh and configured texture sets. On Windows, the standard Painter installation also supplies the decoder for an interactive geometry preview. For painted materials, use **File → Export Textures → glTF PBR Metal Roughness** in Painter. Add the resulting `.glb` or `.gltf` with its companions next to the `.spp`, using the same basename, and rescan. A same-named subfolder also works. [Adobe export templates](https://experienceleague.adobe.com/en/docs/substance-3d-painter/using/export/output-templates/default-output-templates/predefined-presets)

Open **Демобиблиотека** to try the generated cabin, pine and rocks, and textured pennant. Select a group on the left and an asset on the right. Use the mouse to orbit and zoom. Toggle **Сетка** for wireframe or **Часть** to inspect a single part. The cabin has a **Turntable** clip available in the animation controls.

Use **Локальные папки** to open an existing folder without creating a database library. Use the existing **Fab** tab for an optional Fab catalog. For the full list of formats and texture overrides, see [README.ru.md](../README.ru.md).

## Connect and search a library

Open **Обзор** to check the catalog size, connected libraries, processing queue and recent workflow runs. Select a library to see its indexed contents. Select a job to open it in the queue. The queue offers **Показать всю очередь** to clear that selection. Select a workflow run to open its details under **Автоматизация**. The top actions open library setup, the importer, smart search, duplicate detection, projects or the demo.

Open **Индекс**, choose or enter the absolute folder path, then click **Подключить и сканировать**. Filter by library and file type. Search accepts substrings in paths, names, formats, categories, tags, notes and license text.

In the desktop app, drag one folder onto the main workspace or the **Индекс** tab to fill the index path. Drop a folder onto **Локальные папки** to open the separate folder preview form. Check the path and submit the form when ready.

Select **По смыслу** to use offline catalog search. For example, try `стилизованные сосны до 5000 треугольников`, `footstep audio` or `карты нормалей грибов`. Search understands supported English and Russian catalog terms. A triangle budget requires a saved measurement. The file card shows a generated description and the evidence behind the tags. **По тексту** remains available for literal names and paths.

```sh
npm run cli -- search "find low poly trees up to 5000 triangles" --smart --json
```

Select a result to edit its metadata or click **Открыть во вьювере**. Use **Пересканировать** when a library changes. Disconnected libraries disappear from results. Reconnecting the same root restores its records. Originals remain in place.

Scans keep running if you close the index dialog. Open it and select the library to see progress or the last result. Use **Отменить сканирование** while a job is active. Use **Повторить задание** after a failure or interruption. Queued jobs persist across restarts.

### Edit or file a selection

Check the boxes beside search results or use **Выбрать страницу** to select a page. You can keep up to 100 files selected while changing searches, filters or pages. The counter shows how many selected files are outside the current page. Review or remove them in **Действия с выбранными файлами**.

In that panel, add or remove specific tags, set a review mark or enable **Заменить категорию** and enter a category for the selection. An empty replacement clears the category. Use **Применить к выбранным** to save the batch. If an indexed file is marked missing or a tag list would grow beyond 32 entries, the full edit is rejected. Under **Добавить в коллекцию проекта**, choose a project that includes the selected libraries, then choose a collection. The selection resets when you close the index.

### Optional embedding search

Open **Настройки → AI-провайдеры → Семантический поиск** to set the base API URL, model and optional model revision for an installed OpenAI-compatible embedding provider. Save the settings to apply them immediately. For a provider that requires credentials, configure its full launch environment.

```powershell
$env:ASSET_VIEWER_EMBEDDING_URL = 'http://127.0.0.1:11434/v1'
$env:ASSET_VIEWER_EMBEDDING_MODEL = '<installed embedding model>'
```

Use the name of an existing model on the provider. If the provider requires a key, supply `ASSET_VIEWER_EMBEDDING_API_KEY` through your environment. Use HTTPS for an external endpoint. Changing the endpoint or model starts a fresh vector cache for that configuration. If you replace a model under the same name, set a new `ASSET_VIEWER_EMBEDDING_REVISION` and reindex. [OpenAI embeddings API](https://developers.openai.com/api/reference/resources/embeddings/methods/create) · [Ollama compatibility](https://docs.ollama.com/api/openai-compatibility#v1embeddings)

Select a library in **Индекс** and choose **С embeddings**. Click **Индексировать для поиска** and follow the progress count. The stop button finishes the current batch and preserves completed vectors. Enter a request and click **Найти**. You can filter by file type or include a measured triangle budget. Search shows when it uses offline results, including when the provider is unavailable. For large libraries, narrow the result set by library, file type or triangle budget. The comparison limit is shown when hit.

An external provider requires confirmation. Indexing sends filenames plus generated descriptions and tags. Searching sends the query text. Asset bytes, thumbnails, full paths and personal notes stay local. Scanning, watching and offline search work without contacting the provider.

```sh
npm run cli -- embedding-status <library-id> --json
npm run cli -- embedding-index <library-id> --json
npm run cli -- search "an evergreen conifer for a snowy slope" --semantic --library <library-id> --json
```

Repeat `embedding-index` for additional batches. For an external provider add `--allow-remote` to an indexing or search command after reviewing what will be sent.

### Optional AI preview analysis

Start an existing vision model that accepts images and JSON output through the Chat Completions endpoint. Set its URL and model in **Настройки → AI-провайдеры → Анализ миниатюр**. Use HTTPS for external endpoints. For authentication configure the model and URL in the launch environment along with `ASSET_VIEWER_VISION_API_KEY`. [Chat Completions API](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create).

```powershell
$env:ASSET_VIEWER_VISION_URL = 'http://127.0.0.1:11434/v1'
$env:ASSET_VIEWER_VISION_MODEL = '<installed vision model>'
```

Open a supported model or PNG card in **Индекс** and expand **AI-анализ миниатюры**. Choose the report language and click **Подготовить миниатюру** if prompted. Click **Анализировать** to view a saved description, proposed tags and possible game uses. External providers require confirmation for each request. They receive the verified 160 × 160 PNG. The report stays in the index after clearing the PNG cache, while the asset and its thumbnail fingerprint remain current.

The model sees the thumbnail's fixed view and its rendered colors. The technical report supplies measured geometry and dependencies. The catalog stores visual suggestions separately from file metadata. **Повторить анализ** runs the provider again for the current language. Set `ASSET_VIEWER_VISION_REVISION` when changing the model behind the same endpoint and name.

```sh
npm run cli -- preview <asset-id> --verified --json
npm run cli -- vision-status <asset-id> --language en --json
npm run cli -- vision <asset-id> --language en --json
```

For a confirmed external CLI request add `--allow-remote`. Add `--refresh` to run the configured provider again even when its saved report is current.

Provider settings saved in the profile apply to the desktop, server and CLI using that profile. When a provider is configured in the launch environment, its form displays the effective model and host and leaves the saved profile settings available for a future launch. Keep keys in the launch environment.

### Check the profile and engine tools

Open **Настройки → Диагностика** to see the data and log directories, available disk space, thumbnail cache and detection status for both decoder executables. **Проверить индекс** checks the SQLite format and integrity, including when the normal catalog cannot open. **Создать резервную копию** copies the current index to a new file in the profile's `backups` directory. Library files stay in their original folders.

Use **Инструменты движков** in the same dialog to list detected Unity Editor, Unreal Editor and Blender installations and their paths. The inventory discovers installations without starting an editor. Switch **Язык** to English to translate these panels.

### Inspect the parts of an asset

Select an indexed file and expand **Состав ассета**. Follow the branches from a local OBJ to its MTL and the textures that material references. Managed Unity and Unreal imports show the links their import reports recorded. Files such as LOD variants can appear in a separate list under the graph. Missing and changed files show their status on the branch.

Click **Открыть во вьювере** to see the same **Состав ассета** panel beside the model. Click a linked texture to preview it even if it lives in another import folder, then use **Назад к** to return to the model. Verified material descriptions open in the panel with the model still on screen.

Select an underlined file name to open its indexed card or a verified JSON description. Use **Назад к…** to return to the previous card. Choose **English** to translate the graph labels. If a file has changed, rescan the library to refresh its references.

Use `asset-viewer related <asset-id> --json` to read the group. The response includes the primary model ID when several model files belong to the same manifest entry. For package files, the recorded import job ID and asset position identify the existing selective export option.

### Find duplicate and similar assets

Open **Индекс → Дубликаты**. **Побайтовые копии** works as soon as the library has been scanned. For **Совпадающая геометрия** or **Одинаковая миниатюра**, select a library and click **Подготовить библиотеку**. The thumbnail worker prepares entries in the background. Stopping the batch leaves its already queued jobs available to finish. Open a group and select a file to inspect it in the catalog.

Open **Похожие ассеты** in a model or texture card to compare it with prepared files of the same media kind. Similarity uses silhouette and color from a fixed-size preview. Geometry can match across position changes, uniform rescaling and face reordering. The render uses a fixed viewpoint and base material colors. Treat matches as a starting point for inspection when textures, UVs, rigs or materials matter. Supported inputs are GLB, glTF, VRM, OBJ and noninterlaced 8-bit RGB, RGBA or grayscale PNG within the worker limits.

```sh
npm run cli -- similarity-build <library-id> --json
npm run cli -- duplicates --mode geometry --library <library-id> --json
npm run cli -- similar <asset-id> --library <library-id> --json
```

The build command handles one page. When it returns `nextCursor`, use that value as `--after` for the next page. Files that exceed preview limits or fail rendering can remain unprepared. Open the file to view or retry its preview job. Clearing the PNG cache keeps finished fingerprints available for comparison.

### Automate a library

Use **Язык / Language** in Asset Library, Projects or Settings to switch between Russian and English. The choice also controls the main navigation, Overview, Processing Queue, Asset Assistant, automation and the dependency graph. The viewer remembers your choice at the same local address. Open searches, file selections, drafts and workflow settings retain their values. The package importer uses the same language for inspection, reports, export plans and cleanup history. The viewer keeps the current model and audio playback while changing its controls and reports. Desktop folder, archive and cleanup dialogs use the selected language for app-provided labels. Use the report language in the thumbnail analysis panel to select the language of generated AI text.

Select a connected library under **Индекс** and open **Автоматизация**. Choose **При изменении файлов** or **По расписанию** under **Триггер**. Under **Условия импорта**, select package formats and optionally a relative subfolder such as `Incoming/Reviewed` and a maximum package size in MiB. The subfolder includes its descendants. The size includes recorded companions such as Unity resource files and IoStore partitions.

Under **Действия после индексации**, choose whether to import, request GLB or also FBX through Blender, generate previews, and count duplicate groups. The import conditions apply to package selection. The scan still catalogs the connected library. Save the workflow with **Запускать автоматически** checked to start its initial run. **Запустить сейчас** runs any saved workflow on request.

Each run scans and indexes the source library. Selected new packages use the existing managed import, material reconstruction and GLB/FBX conversion paths where supported. The run then indexes the results, prepares the requested previews and records work and duplicate counts for the source and output libraries. The report totals groups computed within each library. The files in the source library remain in place.

Under **Метаданные для миниатюр и дубликатов**, enter a saved manual category or tag exactly as shown on the indexed file and optionally choose a review status. All filled conditions must match. They apply to thumbnails, preview coverage and duplicate reports in the connected library and any indexed import output. Newly imported files typically have empty manual metadata. Use **Без отметки** to include items that have no review status.

Use **Скачать шаблон** to download the current form settings as JSON. In another library, use **Загрузить шаблон**, review the settings and save the workflow. The destination retains its own **Запускать автоматически** setting. A preset can include an import subfolder relative to the selected library.

The app or local server processes schedules while it is running. Reopening the app resumes unfinished workflow steps and processes one missed interval. The history shows linked jobs, failed items and their messages. **Повторить ошибки** reuses the records of eligible failed jobs. **Остановить запуск** stops adding work from that run. Queued jobs have their own controls. Clear **Запускать автоматически** and save to turn off future automatic runs.

An active run retains the settings it started with. If the separate automatic package toggles are enabled, they continue to use their own format selection and default conversion settings. Both paths record the processed package version in the same ledger. Use manual import to process an existing version with a different conversion recipe.

```sh
npm run cli -- automation-status <library-id> --json
npm run cli -- automation-preset <library-id> --json
npm run cli -- automation-run <library-id> --json
npm run cli -- automation-jobs <run-id> --json
npm run cli -- automation-retry <run-id> --json
```

Use `automation-set --set-json` with `enabled`, `revision` and either `settings` or a `preset` object from `automation-preset`. Retain UTF-8 encoding when saving the JSON to a file. A CLI run advances only its linked jobs. Use `--queue` to leave the run to the next running application or server.

Choose **Unreal content folder** to import a loose Unreal asset set as a unit. **Subfolder** selects the folder relative to the library. An empty field selects the library root. The size limit applies to the whole Unreal set, including companion files. Use a separate library or workflow for each independent set.

Use **Defold auto-export folder** to publish ready Defold collections after a package is imported and scanned. Choose a workspace under **Defold project settings** to apply its platform, budget and Bob version. Save the workflow again after changing the workspace settings. The run report shows the export paths and how many assets were skipped. [Defold pipeline](DEFOLD.md#cli-automation-and-mcp).

### Monitor the processing queue

Open **Очередь** in the top bar. Filter scan, package import and thumbnail jobs by type and status. Active jobs appear first, and the first page refreshes while the dialog is open. Set **Язык** to English to switch the queue controls. Job errors appear on their rows.

Use **Пауза** and **Продолжить** to hold or resume a package import. Use **Отменить** to cancel a queued or running job. A cancelled, failed or interrupted job can show **Повторить** when it has attempts remaining. **Карточка** opens the catalog entry for a thumbnail job.

## Plan a game project

Open **Проекты → Новый проект**. Set the engine, target platform, genre and style and describe the game in a sentence or two. Check specific libraries to limit the catalog scope. In **Технический бюджет**, set the limits needed for the project. Saving runs the first local recommendation against the brief.

Open **Помощник** to find assets for several tasks at once. Enter up to six lines, for example `Сосны до 5000 треугольников` and `Звуки шагов по земле`. Pick a project to apply its libraries and technical budget, or search the entire local index. Each group shows the matches, their evidence and tasks that still need assets. The planner works offline.

Expand **Визуальный отчёт / Visual report** on a match to read its saved description, tags, suggestions and provenance. If a report is available in one language, the Assistant shows it in that language. Open **Карточка / Inspect** to run a new analysis on a supported file. Defold projects also show which file formats the export accepts and which require conversion.

Enable **Искать в визуальных отчётах / Search saved visual reports** to match visible features such as a roof color even when the file name and catalog metadata have no such term. The search uses saved descriptions and tags locally, with the project's existing libraries and budgets. Report matches identify the model that produced the description. CLI callers can use `project-shortlist --visual-reports`. The scoped MCP tool `plan_project_shortlist` accepts `useVisualReports: true`.

In a multiline project brief, a triangle limit applies to the task on that line when you run it through the Assistant. Put a common limit for all tasks and collection exports in **Технический бюджет**.

Use **Выбрать первые варианты** or select individual files. For a project, choose a collection and use **Добавить в коллекцию**. **Открыть коллекцию** opens that selection in Projects. Without a project, **Новый проект** copies the draft into the project editor for review before saving.

Use **Подбор** to narrow the result with a phrase such as `сосны до 5000 треугольников` or an asset type. The list shows the known technical description and the terms matched in the catalog. Measurements required by a configured budget must be available for an asset to appear. Results draw from up to 300 matching candidates. Open **Карточка** to inspect an indexed asset or **Открыть** to preview it.

Select files and use **Добавить в коллекцию**. Open **Коллекции** to create a named collection or review an existing one. Removing members from a collection edits the selection in the index. Archiving a project keeps its description and collections available for later restoration.

**План экспорта · JSON** downloads the plan for the current collection page. It contains relative file names, recorded hashes, budget results and dependency evidence. A managed package entry can include `package.jobId` and `package.asset`, which identify the existing selective package export. Use the package export workflow to preview the destination and publish files.

```sh
npm run cli -- projects --json
npm run cli -- project-recommend <project-id> "сосны до 5000 треугольников" --json
npm run cli -- project-shortlist <project-id> "pine models under 5000 triangles" --json
npm run cli -- project-members <project-id> <collection-id> --add <asset-id> --json
npm run cli -- project-export-plan <project-id> <collection-id> --json
```

## Import a Unity package

Open **Индекс → Импорт пакетов Unity и Unreal**. In the desktop app, drop up to 16 files onto the main workspace or importer. Review the list of paths, then click **Проанализировать**. Use **Выбрать файлы…** to choose packages with the system picker, or **Выбрать папку ресурсов…** to inspect a project folder. In the browser, enter the full local path and click **Проанализировать**. Expand a package to see its contents, then choose **Обработать и добавить в индекс**. With multiple packages analyzed, **Обработать проанализированные пакеты** queues the remaining packages using settings supported by each format. The jobs list displays progress and offers cancellation or retry where available.

For one-time folder import, expand **Найти пакеты в папке** and choose the directory or enter its absolute path. Search checks nested files by header or trailer, including renamed archives. It also recognizes Unity projects, local UPM packages, Unreal projects and folders of loose Unreal assets. A GZIP file is a Unity Package candidate until analysis checks its archive contents. Select entries and click **Проанализировать выбранные**, then queue the analyzed packages. Each page contains up to 16 entries. Queue a page before analyzing the next one. Use a smaller subfolder if the search reaches its limit of 500 candidates or 20,000 directory entries.

You can also drop a folder onto the **Импорт UE / Unity…** toolbar button or into the source and destination fields of the folder processing form. Review both fields before starting the run.

```sh
npm run cli -- package-folder "/absolute/path/incoming" --json
npm run cli -- package-folder "/absolute/path/incoming" --import --json
```

The CLI lists candidates by default. With `--import`, it analyzes, queues and indexes each successful package in sequence. You can add `--export fbx,glb` and use `--mode auto` with `--unity-version` or `--unreal-version` to select an installed editor. The command prints one result per source and exits with a failure code if it encounters an analysis, import or indexing error. Both folder workflows leave automatic watching settings intact.

In the desktop toolbar, click **Импорт UE / Unity…** and select a source folder. It can contain packages for both engines. The index opens the folder form in automatic mode with FBX and GLB for that run. Leave the results path empty to use the app's regular library, or click **Обзор…** next to the results path to choose a shared location. The quick import prefills the shared destination from the previous run when available. Click **Обработать папку** to import and index the results. If you turn off shared library storage, the optional destination receives a separate export. Each package has a subfolder containing converted files, directly usable textures, models and audio, and a manifest linking them to the original import.

Enable **Хранить файлы библиотеки в общей папке** to use the chosen destination for the indexed files. Asset Viewer creates an `AssetViewer-Library-…` workspace there and processes each package directly into that workspace. The option applies to new imports. Keep the workspace available at its recorded path to open previews and reports.

When a run uses the same destination again, Asset Viewer reuses matching results after verifying reports and file hashes. The status shows how many results were reused. A standard export keeps an already modified export and creates a fresh directory for the next copy.

After import, use **Оставить исходники** to finish the run, or **Проверить очистку** to review eligible originals. A completed loose Unreal import also offers **Исходники в корзину…**. Each eligible operation requires a fresh confirmation. The native dialog shows the eligible files and their total size.

Use **Приостановить** in an import job row to hold a queued package or stop the current conversion. **Продолжить** starts that package again with the same settings after it reaches **На паузе**. The app remembers one folder run per profile, including its destination and progress. After restart it continues pending work or waits at the paused package. If the app closed during cleanup, use **Проверить очистку** to review the remaining eligible files or **Оставить исходники** to finish the run. The CLI actions `jobs <job-id> --pause` and `jobs <job-id> --resume` update the same queue used by the running app.

Eligible loose Unreal assets need a separate native copy with the same SHA-256 and verified dependencies and outputs. Cleanup leaves project files, containers such as UnityFS and Pak, and partial imports in place. Older compact options and saved opt-outs no longer authorize movement or removal. Use **Экспортировать в папку** in a package report to export the available native copies. The system controls whether trashed files are recoverable.

Open **Журнал очистки** in the index dialog to see completed, cancelled and interrupted operations. Expand an operation to see each original path and its recorded outcome. A path with an unknown outcome shows where execution was interrupted. Older entries show the totals recorded at the time.

For a completed container import, open **Архив исходников → Сохранить архив…** and choose a folder outside the source, projects and library storage. The new `Archive/Source` folder contains the original Unity Package, UnityFS, Unity serialized assets, Pak or IoStore files. IoStore copies include the TOC and all partitions used for the import. Unity copies include the recorded companion files and available checked bundle manifests.

Use **Проверить архив…** in the same job report and select the saved `Archive` folder. It compares `archive.json` and the saved bytes with the original import fingerprint. Verification works after the original container becomes unavailable if the import report is still available. You can reimport from `Archive/Source`. Creating an archive is a separate copy operation. Container sources stay outside the recycle plan.

Under **Показать файлы**, the report distinguishes processing status, recovery limitations, native-copy evidence and cleanup eligibility. A recorded copy describes import evidence. The archive verification action checks current bytes.

Use **Показать в индексе** after the scan completes. Supported originals such as FBX, GLB and PNG retain their original bytes and `Assets/` or `Packages/` paths. The application copies them into its data directory and uses the existing viewer. The report shows unavailable and excluded entries.

**Без Unity** is the default mode. **Авто** and **С Unity Editor** also allow an installed Unity 6000 final or patch release to export supported native objects. Enter a preferred Editor version or leave it blank to use a detected installation. Both modes use the direct pipeline for supported originals. The first Editor run may download the pinned FBX Exporter and its dependencies from the Unity registry. The job keeps the original assets and reports any Editor or per-asset export issue.

The job result shows the managed output directory. **Отчёт об импорте → Показать файлы** lists the result for each asset and model format. The original tree lives in `Source/`. With a format selected, the export also contains `Models/`, `Textures/`, `Materials/`, `Animations/`, `Audio/`, `Previews/` and `Metadata/`. Original FBX and GLB files can be copied directly. Blender 4.5 or newer can produce FBX and GLB derivatives from OBJ, glTF, GLB and binary FBX. Original textures are copied byte for byte. An FBX copied from the package can still need its external textures relinked. Individual conversion failures appear in the report and other assets continue.

The Unity bridge exports whole prefabs and their mesh renderers as individual FBX files, standalone transform animations as FBX, supported readable textures as PNG and material texture bindings as JSON. GLB previews of Unity geometry use Blender. Unity scenes, binary Unity assets, assets with custom serialized components and shader graphs remain source files or diagnostic entries.

The reports are `manifest.json`, `dependencies.json` and `conversion-report.json`. They record source paths, GUIDs, available file IDs, hashes, dependency status and how each artifact was made. An unchanged archive with the same mode, formats and tool installations reuses verified output. Fab package import remains pending.

```sh
npm run cli -- package-inspect "/absolute/path/example.unitypackage" --json
npm run cli -- package-import "/absolute/path/example.unitypackage" --dry-run --json
npm run cli -- package-import "/absolute/path/example.unitypackage" --json
npm run cli -- package-import "/absolute/path/example.unitypackage" --export fbx,glb --json
npm run cli -- package-import "/absolute/path/example.unitypackage" --mode engine-assisted --unity-version 6000.3.10f1 --export fbx,glb --json
npm run cli -- jobs --type package-import --json
```

The default CLI command waits for extraction and indexing. Add `--queue` to hand processing to the running desktop app or loopback server.

## Import a Unity project or local UPM package

In **Импорт пакетов Unity и Unreal**, click **Выбрать папку ресурсов…** or paste the absolute folder path. Use the project root that contains `Assets` and `ProjectSettings`, or the package root that contains `package.json`. Analyze the folder and click **Обработать и добавить в индекс**. The report includes the project's Unity version, included UPM packages, original paths and resolved GUID links. The input folder stays read-only.

Project import includes embedded packages and local folder dependencies contained in the project. Registry packages, project caches, external dependencies and UPM tarballs are outside this workflow. Select a separate local UPM folder directly to import it. For optional Editor conversion, the importer uses the project's declared Unity version when you leave the version field blank. [Unity package manifests](https://docs.unity.com/en-us/engine/6000.0/manual/packages-list/cus-pkg-development/upm-manifest-pkg).

```sh
npm run cli -- package-inspect "/absolute/path/MyUnityProject" --json
npm run cli -- package-import "/absolute/path/com.example.assets" --export fbx,glb --json
```

## Save completed imports to a folder

In **Отчёт об импорте**, open **Экспортировать в папку** for the whole package. For one resource, click **Показать файлы** and use **Выбрать для экспорта** on its row. Choose an existing destination outside connected libraries. Click **Составить план** to review files, size and known missing links. **Экспортировать** creates a new subdirectory with the artifacts and three reports. A single-resource export includes known linked resources with their relative paths. UnityFS and Pak reports show when dependency coverage is limited.

The CLI returns a plan by default. Add `--asset <offset>` for a resource's zero-based position in the manifest. Use the same arguments with `--plan-key` followed by the returned key to publish the export.

```sh
npm run cli -- package-export <job-id> "/absolute/existing/output" --json
npm run cli -- package-export <job-id> "/absolute/existing/output" --plan-key <key> --json
```

## Inspect and import a Unity AssetBundle

The importer recognizes stock UnityFS by its file signature. Select or drop a bundle in **Импорт пакетов Unity и Unreal**, or enter its path and click **Проанализировать**. Expand the result for the container version, Unity version and serialized object IDs. **Обработать и добавить в индекс** queues PNG, GLB and WAV output for supported objects. Select **FBX** to request an additional Blender export. UnityFS always uses the independent decoder, including when it is submitted with `.unitypackage` files configured to use Unity Editor.

The Windows app includes the decoder. For source runs, follow the [worker build instructions](BUILD.md). The same interface is available in the CLI:

```sh
npm run cli -- package-inspect "/absolute/path/example.bundle" --json
npm run cli -- package-import "/absolute/path/example.bundle" --json
npm run cli -- package-import "/absolute/path/example.bundle" --export fbx --queue --json
```

Inspection lists the archive and Unity versions and up to 500 serialized objects with their IDs and support status. The worker handles stored and LZ4 blocks. It publishes the highest-resolution mip of supported RGBA32, DXT1, DXT5, BC4, BC5 and BC7 Texture2D objects as PNG at their recorded dimensions, up to 8192 × 8192 within the package and resource limits. Texture data can be inline or in a matching `.resS` member. Above 2048 pixels on either axis, the viewer uses a separate preview with a 1024-pixel long side. **Локальный исходник** and package export give access to the full PNG. The report records textures skipped when the budget is exhausted.

Supported triangle meshes retain submeshes and their available vertex attributes. Skinned meshes with a verified renderer retain their bone hierarchy, inverse bind matrices and up to eight influences per vertex. The report lists the bone and influence counts. If Blender is unavailable, the GLB and PNG still reach the index.

Unpacked sprites and rectangular SpriteAtlas entries with a supported texture in the same serialized member produce individual `Sprite-*.png` files. The PNGs preserve the sprite dimensions and transparency. Sprites and atlases have the same 8192-pixel side limit. Extraction reads the sprite's region, so it can succeed when the budget is too small to publish the atlas. The viewer uses a separate 1024-pixel preview for a sprite with either side above 2048 pixels. The report records the crop and texture reference, plus the atlas ID, orientation and offset for packed sprites. Exporting a single sprite includes its linked texture when that texture was recovered. Tight packing, scaled atlas variants, separate alpha textures and references to other serialized members appear as unsupported in the report. [Unity Sprite API](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Sprite.html).

Mono and stereo AudioClips with 16-bit PCM in a single-sound FSB5 bank produce WAV files with the same sample values and sample rate. Open a WAV result from the index with **Открыть во вьюере** to play it. Export supports an embedded `.resource` entry and a maximum WAV size of 32 MiB. Vorbis, other codecs and external resource references are reported individually. [Unity audio import settings](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AudioImporterSampleSettings.html).

Keep the native `.manifest` files and referenced bundles together when a renderer, mesh, material or texture is stored in a separate bundle. The importer follows the verified links and rebuilds supported Standard, Standard Specular and URP Lit materials. The report marks unsupported cases, including missing or conflicting rigs, blend shapes, mesh compression and binary Unity animation clips. A repeated import with the same input fingerprint, output formats and tool versions reuses verified results.

Standard Specular exports its reflection color through `KHR_materials_specular`. For `_SpecGlossMap`, RGB supplies the reflection color and alpha supplies smoothness unless the shader uses albedo alpha for smoothness. The original map, shader identifier, keywords and blend settings remain in the material report. Unity Fade exports as glTF alpha blend. Unity Transparent uses the same glTF blend with an approximation of its reflection behavior, which the report identifies. [Khronos specular extension](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_specular). [Unity Standard render modes](https://github.com/Unity-Technologies/UnityCsReference/blob/master/Editor/Mono/Inspector/StandardShaderGUI.cs).

Stock URP Lit supports metallic and specular workflows, opaque or cutout surfaces and the Alpha blend mode. The GLB preserves double-sided rendering and the cutout threshold. The report identifies approximated transparent reflections, unsupported blend or cull states and unsupported shader features. URP Shader Graph materials retain the native references and saved properties in the report. [Unity URP Lit inputs](https://github.com/Unity-Technologies/Graphics/blob/6000.3/staging/Packages/com.unity.render-pipelines.universal/Shaders/LitInput.hlsl). [Unity URP surface settings](https://github.com/Unity-Technologies/Graphics/blob/6000.3/staging/Packages/com.unity.render-pipelines.universal/Editor/ShaderGUI/BaseShaderGUI.cs).

Stock URP Simple Lit supports tinted highlight maps, constant highlight colors and disabled highlights. The GLB retains the base map's alpha for cutout even when the same channel also supplies smoothness. It uses PBR lighting to approximate the original Blinn–Phong highlights. The source bundle and material report preserve the source references and parameters. [Unity Simple Lit inputs](https://github.com/Unity-Technologies/Graphics/blob/6000.3/staging/Packages/com.unity.render-pipelines.universal/Shaders/SimpleLitInput.hlsl).

Stock HDRP Lit supports Standard and Specular Color materials, Mask Map remapping, tangent-space normals, emission, opaque and cutout surfaces and Alpha blending. Base and emissive textures can use separate UV sets. Their channel assignments are available in GLB and the import report when an FBX is also exported. The report identifies planar and triplanar projection and other unsupported features. The original Mask Map keeps its blue detail channel. The GLB uses an approximation for HDRP specular energy conservation and unsupported backface normal modes. [Unity HDRP Mask and Detail Maps](https://docs.unity.cn/Packages/com.unity.render-pipelines.high-definition%4017.0/manual/Mask-Map-and-Detail-Map.html). [Unity HDRP Lit layer inputs](https://github.com/Unity-Technologies/Graphics/blob/6000.3/staging/Packages/com.unity.render-pipelines.high-definition/Runtime/Material/Lit/LitDataIndividualLayer.hlsl).

Stock Unlit materials retain their independent color and opacity in GLB. Unity's Built-in Color, Texture, Transparent and Transparent Cutout shaders are supported when their Shader records are available. URP and HDRP Unlit also support verified alpha cutoff, alpha blending and double-sided rendering. The report identifies unsupported blend modes, HDRP distortion and separate HDRP emission. The FBX export flags the Unlit shading model as available in GLB. [Khronos Unlit extension](https://raw.githubusercontent.com/KhronosGroup/glTF/main/extensions/2.0/Khronos/KHR_materials_unlit/README.md). [Unity HDRP Unlit inputs](https://github.com/Unity-Technologies/Graphics/blob/6000.3/staging/Packages/com.unity.render-pipelines.high-definition/Runtime/Material/Unlit/UnlitData.hlsl).

URP Lit detail color and normals can be baked into the matching GLB maps. Detail mask alpha controls the amount of each layer. The report identifies incompatible UVs or samplers and notes approximations for linear filtering or mipmaps. Separately exported source textures and material bindings preserve the authored detail layers for editing. [Unity URP Lit detail inputs](https://raw.githubusercontent.com/Unity-Technologies/Graphics/6000.3/staging/Packages/com.unity.render-pipelines.universal/Shaders/LitInput.hlsl).

HDRP Lit Detail Maps can also bake color, normals and roughness. The blue channel of the Mask Map controls coverage. An independent detail color or roughness layer can use a secondary UV channel. The report identifies combinations where a primary texture and detail layer require different UV sets, and normal layers without a supported UV0 basis. [Unity HDRP Lit detail inputs](https://raw.githubusercontent.com/Unity-Technologies/Graphics/6000.3/staging/Packages/com.unity.render-pipelines.high-definition/Runtime/Material/Lit/LitDataIndividualLayer.hlsl).

Stock Built-in Standard and Standard Specular bake the active detail color and normal maps using alpha coverage. An independent detail color layer can retain UV1. Layers with incompatible UVs keep the primary maps and show a diagnostic in the import report. The color bake uses Unity's Linear rendering formula and reports that assumption. The original detail maps and bindings are available for selective export. [Unity 6000.3.10f1 Built-in shader sources](https://download.unity3d.com/download_unity/e35f0c77bd8e/builtin_shaders-6000.3.10f1.zip).

## Import a standalone binary Unity file

Select a binary `.asset` or `.assets` file in the same importer, or find it with **Найти пакеты в папке**. The decoder reads little-endian formats 22 and 23. With embedded type trees, supported static meshes become GLB with optional FBX. Supported RGBA32, DXT1 and DXT5 textures become PNG and 16-bit PCM AudioClips become WAV. Files with the type trees removed can export those textures and audio from verified Windows Player builds from Unity 6000.3.10f1 and 6000.6.0f1. Missing schemas and unsupported objects appear in the report.

Keep the original filenames. For example, put `resources.assets`, `resources.assets.resS` and `resources.resource` in the same directory and select `resources.assets`. Inspection lists the matching files. Each companion can be up to 256 MiB, with a 512 MiB total. If a companion changes while the import is pending, run inspection again. Text-based Unity YAML files continue to be handled by the Unity package importer.

```sh
npm run cli -- package-inspect "/absolute/path/mesh.asset" --json
npm run cli -- package-import "/absolute/path/mesh.asset" --export fbx --json
```

## Automatically import packages from a folder

Open **Индекс**, connect the incoming folder, select it under **Библиотека**, then expand **Автоимпорт пакетов** and enable the formats you want. The app checks existing files and new or changed files in subfolders while it is running. It confirms the format from the contents before extracting anything. Results are indexed in managed libraries, and progress and reports appear in **Импорт пакетов Unity и Unreal**.

- **.unitypackage** extracts the originals and requests FBX and GLB for supported models.
- **UnityFS** watches `.bundle` and `.unity3d`, decodes supported textures, sprites, static and skinned meshes, and audio. It requests FBX where Blender is available.
- **Бинарные Unity** watches `.asset`, `.assets` and `.sharedAssets` with a supported binary header. Keep the primary file and its matching `.resS` and `.resource` files together. A new or changed companion queues a new import, even when the primary file stays the same. The switch applies to binary files and leaves Unity YAML assets out of the queue.
- **Unreal Pak** watches `.pak`, extracts supported original files and reads supported cooked UE4.27 textures and material bindings without Unreal Editor.
- **Unreal IoStore** watches `.utoc` and its matching `.ucas` partitions. Keep them in the same directory. The app waits until the files contain all stored blocks and queues a new import when the TOC or a partition changes. It indexes supported embedded files and versioned UE5 Zen textures, sounds and static models. The watcher requests GLB and FBX for supported models.

Turning off a format cancels its active automatic imports for that folder. The settings and SHA-256 history survive restarts. Use **Повторить** in a job row to retry a failed, interrupted or cancelled import. For a renamed archive, use manual inspection to detect the format by contents.

```sh
npm run cli -- libraries --json
npm run cli -- watch-packages <library-id> on --json
npm run cli -- watch-packages <library-id> on --format unityfs --json
npm run cli -- watch-packages <library-id> on --format unity-serialized --json
npm run cli -- watch-packages <library-id> on --format unreal-pak --json
npm run cli -- watch-packages <library-id> on --format unreal-iostore --json
npm run cli -- jobs --type package-import --json
```

## Detect installed editors and Blender

Use **Найти установленные инструменты** in the Unity package importer, or run the diagnostics from the CLI. Discovery checks standard locations, Unity Hub, Epic Launcher metadata and Steam libraries where applicable. The package importer can still extract supported files when the list is empty.

```sh
npm run cli -- engines --json
npm run cli -- engines --unity-project "/absolute/path/UnityProject" --json
npm run cli -- engines --unreal-project "/absolute/path/Game.uproject" --json
```

The Unity check reports an exact project version if installed, or a candidate from the same release series. The Unreal check reports an installation matching the project association.

## Inspect and export Unreal content

Select an Unreal project root, a `.uproject` file, an asset folder or a loose `.uasset` or `.umap`. If a project root has several descriptors, select the matching `.uproject`. The default mode, **Без редактора**, copies eligible packages and their matching sidecars to `Source/Content`, records checksums and adds supported file types to the index. Recognized cooked and unversioned assets are preserved as original bytes. Use the job report to export a whole import or one package with its sidecars. [Unreal project directory structure](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-engine-directory-structure).

Supported UE4 editor assets can yield PCM WAV or source PNG without an editor. Their output appears under `Audio/` and `Textures/`. Supported Texture2D source layouts identify the source image by its own bulk record. BGRA source art is losslessly reordered to standard RGBA without changing resolution or alpha. Supported grayscale and other correctly ordered images retain their original PNG bytes. The manifest records when the channels were reordered. Reimport the source package to regenerate PNGs from an older import. [UE4 texture source serialization](https://github.com/folgerwang/UnrealEngine/blob/release/Engine/Source/Runtime/Engine/Private/Texture.cpp#L620-L675).

Stock versioned cooked UE4.27 packages can yield PNGs from supported `Texture2D` mips and JSON descriptions of serialized material overrides. Keep the matching `.uexp`, `.ubulk` and `.uptnl` files beside the `.uasset`. Select the whole `Content` folder to resolve parent materials and texture references within it. A single-package export also includes the available linked packages and their companion files. Native cooked packages stay outside the deletion prompt.

Loose, Pak and IoStore texture imports support linear BC4 masks and BC5 textures. BC4 appears as grayscale. BC5 keeps its red and green channels and uses blue for the reconstructed Z component when the asset declares normal-map compression. Other BC5 textures use zero for blue. The manifest records when Z was reconstructed. [Microsoft BC4 and BC5 layouts](https://learn.microsoft.com/en-us/windows/win32/direct3d10/d3d10-graphics-programming-guide-resources-block-compression#bc4).

Supported cooked BC7 textures export as RGBA PNG with the original mip dimensions, alpha channel and sRGB or linear setting. A verified linear BC7 texture can supply packed material channels. Reimport a previously processed source to generate BC7 previews. [Unreal texture compression settings](https://dev.epicgames.com/documentation/en-us/unreal-engine/texture-compression-settings?application_version=4.27).

For loose packages and Pak members, the UE4.27 reader can extract PCM WAV or Vorbis Ogg from versioned `SoundWave` assets. Streaming chunks can use matching sidecars. The published audio preserves its encoded bytes and plays from the index. The report distinguishes absent bulk data, unsupported codecs and audio that failed validation.

Loose UE4.27 cooked StaticMesh packages also produce glTF and BIN files for each readable render LOD. **GLB-предпросмотр** packages those buffers directly. **FBX** uses a local Blender installation. The report shows unavailable LODs and any tangent precision reduction. Supported Base Color and emissive bindings require an exact in-folder material reference and a corroborating UV0 texture reference. Section collision flags are retained as metadata.

Loose UE4.27, Pak and supported Zen imports can attach BC5 normal maps and linear ORM, MRA or RMA surface maps when the material and its UV0 references confirm the match. The viewer keeps the derived normal and repacked ORM PNGs alongside the extracted textures. Selection and export of a model include these maps through the material dependencies. The material report shows unresolved maps and cases that require the original shader.

Versioned UE4.27 cooked skeletal meshes in loose packages and Pak can also open as skinned GLBs and export through Blender to FBX. Each readable LOD retains the reference pose, up to eight weights per vertex and any verified texture links. Keep matching `.uexp` and `.ubulk` files beside the `.uasset` when the package uses them. Cooked animation clips, morph targets, cloth and additional weight profiles remain in the native files.

Loose UE4 and Pak import save `Metadata/Skeletons/<asset-id>/reference.json` for supported skeletons and skeletal meshes. Each file contains bone names, parents and local transforms in Unreal coordinates and centimeters. The import report lists the skeletons, mesh reference poses, matching links and unavailable files. Selecting a mesh for export also includes its linked skeleton when the package was available in the same import. A mesh with only reference-pose metadata remains extracted. A usable skinned model also requires geometry and vertex weights.

Loose and Pak imports recover boxes, spheres, capsules and convex hulls from an owned BodySetup in stock versioned UE4.27 packages. The JSON under `Metadata/` retains the dimensions and transforms in Unreal units. A separate GLB under `Previews/` displays those shapes in meters and appears in the index. The JSON identifies hulls reconstructed from vertex positions and lists malformed or unsupported shapes. Selective model exports include both collision files when present. Cooked physics blobs and complex triangle collision remain in the native packages. [Unreal Engine simple and complex collision](https://dev.epicgames.com/documentation/unreal-engine/simple-versus-complex-collision?application_version=4.27).

**Без редактора** also extracts the source geometry and material slots from supported UE4 StaticMesh packages with package version 522 and editor object version 40. It saves glTF/BIN pairs for the LODs with serialized geometry and reports LODs that require an Unreal build. The original mesh conversion preserves the first UV channel, supported vertex colors and valid source normals and tangents. Select **FBX** or **GLB** for additional outputs through a locally installed Blender. Source cleanup verifies both files of each glTF/BIN pair before offering to recycle the source.

Set `ASSET_VIEWER_UE_VIEWER` to the absolute path of a trusted local UE Viewer executable, build 1590 or later, before launching Asset Viewer or its CLI to decode additional supported UE4 meshes and animation clips. Include the skeletal mesh and animations in the same import. When sampled ActorX translation and rotation tracks match a single skeleton, the importer creates an animated glTF and uses it for the requested FBX and GLB exports when Blender is available. Open an animated glTF or GLB in the viewer and choose a clip from the animation list. The original PSA and any companion settings remain available under `Animations/`, including when a clip cannot be bound. [UE Viewer](https://www.gildor.org/en/projects/umodel).

Supported stock UE4 static meshes also publish their simple collision shapes without Unreal Editor, UE Viewer or Blender. The import report lists the shape count. Open the collision GLB from the indexed library to inspect the shapes. Its companion `collision.json` keeps the Unreal coordinates and supported BodySetup settings. The GLB tessellates curved primitives and leaves out zero-area triangles. The JSON keeps the stored convex vertices and face indices. Cooked and complex physics meshes require a separate decoder. [UE4 physics shapes](https://dev.epicgames.com/documentation/en-us/unreal-engine/physics-bodies-reference?application_version=4.27).

Stock SoundCue assets in supported UE4 editor packages publish `*.soundcue.json` under `Audio/Cues/`. The graph records supported serialized playback settings and references to extracted WAV files. Wave Player, Random and Delay settings are supported. Exporting a single cue also copies its linked WAVs. The report identifies missing WAV files and unsupported nodes. To listen to the source audio, open the WAV from the index. Unreal still handles runtime mixing and attenuation. [UE4 Sound Cue nodes](https://dev.epicgames.com/documentation/en-us/unreal-engine/sound-cue-reference?application_version=4.27).

Older UE4 editor materials from the supported 514 layout also publish parent links, texture links and scalar and vector overrides. A folder selection may contain nested Unreal projects. When the referring asset belongs to a project inside that selection, `/Game/` links resolve against that project's `Content` tree. Exporting one material includes its linked material descriptions and texture files.

The importer recovers material instance parameters, parent references and texture streaming data directly from supported stock UE4 editor packages. It saves those properties under `Materials/`. With UE Viewer configured, it also uses that tool's material dumps where available. When a model slot identifies one material and an explicit map matches the available texture evidence, an additional `*-materials.gltf` links supported base color, emissive, normal and packed surface textures on UV0. Direct tangent-space normal maps account for the texture's Unreal import flag and generate an OpenGL PNG if its green channel needs inversion. Explicit ORM maps use the published texture PNG. Explicit RMA and MRA maps in supported 8-bit RGB or RGBA PNGs get a separate ORM PNG at the original resolution. Blender prefers the textured variant for FBX and GLB. Exporting an individual mesh includes the linked materials and textures. [Unreal texture masks](https://dev.epicgames.com/documentation/en-us/unreal-engine/using-texture-masks-in-unreal-engine). [glTF 2.0 material channels](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html).

Supported UE4 cutouts such as grass and foliage retain their mask, clipping threshold and double-sided setting in glTF and GLB. A mask can come from a texture's alpha channel or a separate grayscale PNG. When a supported color source is unavailable, the cutout uses neutral color and the import report records that limitation. Translucent materials, custom shader operations and collisions still require separate handling. [Unreal opacity masks](https://dev.epicgames.com/documentation/unreal-engine/material-inputs?application_version=4.27).

For a trusted project or Content folder, choose **С редактором** or **Авто** to request native conversion. Specify **Версия Unreal** when you want a particular installed version. With an available editor, FBX output can also produce GLB previews if Blender is installed. The job retains its direct copies if the editor is unavailable.

In **Без движка**, compatible UE4 editor skeletal meshes from the 514 layout export a single render LOD with the reference pose, skin weights, UV layers and material slots. Choose GLB for a self-contained preview with any verified texture bindings, or FBX to convert through installed Blender. The original mesh stays available for selective export and is excluded from source cleanup. Morph targets and cloth simulation remain in the original package.

Include the `AnimSequence`, its `Skeleton` and the mesh in the same import to recover raw UE4 514 bone animation. Open the model's GLB, animated glTF or converted FBX, choose a clip and click **Пуск**. FBX conversion requires Blender. Each matched clip also has a standalone skeleton GLB in `Animations/` that can be previewed and exported on its own. The viewer uses up to eight bone weights per vertex for deformation and framing in GLB, glTF and FBX previews. For FBX vertices with more than eight weights it uses the eight largest. Compressed tracks, additive clips, custom retargeting, notify events and curve graphs remain in the source packages.

Blender FBX conversion samples authored subframes and the final pose at the clip's exact endpoint. Reimport the original Unreal files with FBX selected to regenerate earlier exports with this timing.

```sh
npm run cli -- package-import "/absolute/path/Project.uproject" --json
npm run cli -- package-import "/absolute/path/Content" --export fbx,glb --json
npm run cli -- package-import "/absolute/path/Project.uproject" --mode engine-assisted --unreal-version 5.7 --export fbx,glb --json
```

Use `unreal-inspect` with a `.uproject`, its `Content` folder or an individual Unreal file. The inspection classifies supported loose package headers as editor, cooked, unversioned or unknown, recognizes standard Pak and IoStore headers and lists companion files. Project inspection reads up to 30,000 directory entries and returns counts and the first 500 matches. The command does not require Unreal Editor.

```sh
npm run cli -- unreal-inspect "/absolute/path/Project.uproject" --json
npm run cli -- unreal-export "/absolute/path/Project.uproject" --unreal-version 5.7 --json
```

`unreal-export` is an opt-in CLI preview for trusted editor content. Select a `.uproject` or a `Content` folder. It needs a locally discovered Unreal Editor 5.1 or newer and selects the associated build when available. For a folder without an association, it can use the latest compatible detected Editor. You can override the version. The temporary project uses bundled Python and only stages eligible assets under `/Game`. It reports missing dependencies and unsupported resources.

The bridge requests FBX for static meshes, skeletal meshes and animation sequences, PNG for supported textures and WAV for audio. Materials and standalone skeletons produce JSON metadata. Verified outputs publish under the app's managed import folder and discoverable files are added to the shared index. The manifest records source paths and hashes. The Editor bridge still needs end-to-end validation with a native Unreal installation.

Use **Индекс → Импорт пакетов Unity и Unreal** to inspect a stock Pak with a supported unencrypted index. Select a file or drop it into the importer. Inspection lists up to 500 entries. Click **Обработать и добавить в индекс** to queue extraction into `imports/unreal-pak-v1/`. The job shows status, opens the report and links to the indexed files when available.

The Windows installer and portable app include the Pak decoder. For the CLI from source, build the worker once. [Build instructions](BUILD.md).

```sh
npm run cli -- package-inspect "/absolute/path/example.pak" --json
npm run cli -- package-import "/absolute/path/example.pak" --json
npm run cli -- package-import "/absolute/path/example.pak" --export fbx,glb --json
npm run cli -- package-import "/absolute/path/example.pak" --queue --json
```

The independent worker handles stored and Zlib-compressed entries from supported stock Pak layouts. Supported embedded FBX, GLB, PNG and WAV files retain their bytes. Valid Unreal packages and matching companions are saved to `Source/` with their archive-relative paths. Versioned cooked UE4.27 `Texture2D` exports with BGRA8, RGBA8, G8, DXT1, DXT5, BC4, BC5 or BC7 pixels can also produce a PNG from the first readable mip within the supported size. The report identifies the mip and original format. Repeated imports reuse verified artifacts. The dedicated `unreal-extract` command and Pak folder watching use the same decoder. Unversioned and virtual texture decoding remain pending.

Supported stock versioned UE4.27 cooked static meshes produce an indexed GLB for each available render LOD during Pak import. Models retain UV sets, vertex colors, normals, material sections and verified texture bindings. Select **FBX**, pass `--export fbx,glb` to `package-import`, or pass `--fbx` to `unreal-extract` to also convert the LODs through installed Blender. Folder quick import and Pak watching request both formats. If a bulk LOD is missing, the report lists the missing LOD count and the available LODs still enter the library. Selective export includes the native mesh companions and resolved material chain.

Stock versioned UE4.27 `Material` and `MaterialInstanceConstant` packages produce `.material.json` files in `Materials/`. They retain the parent reference, texture, scalar and vector parameters, and available surface settings. The importer follows qualified `/Game/` references within the same project `Content` tree and marks unavailable references in the report. Selective export includes the resolved parent chain, textures and their native companions. Where available, texture bindings show the decoded texture's color space alongside the parameter role. Compiled shader data and material graphs remain in the native files. Reimport a previously processed Pak to use this decoder. [UE4.27 material instances](https://dev.epicgames.com/documentation/unreal-engine/instanced-materials?application_version=4.27).

Use **Архив исходников** to retain a verified copy of the Pak container, including entries the decoder does not understand.

### Unreal IoStore

Select a `.utoc` or one of its `.ucas` files in **Импорт пакетов Unity и Unreal**. Keep all numbered partitions beside the TOC. Folder search lists one entry for each TOC, and **Импорт UE / Unity…** can process those entries with the folder workflow. The inspection lists the files used to build the import fingerprint. The worker handles directory-indexed, unencrypted and unsigned TOC versions 2 to 8 with stored or Zlib blocks. Unsupported codecs appear in the report.

Supported embedded WAV, PNG, FBX and GLB files keep their bytes and enter the normal library. Named cooked packages, bulk data and embedded AssetRegistry files are retained in `Source/` as raw IoStore chunks. The manifest records their chunk IDs, paths and hashes.

Stock UE5.3 and 5.4 Zen `Texture2D` packages with versioned properties can also produce indexed PNGs. The worker reads BGRA8, RGBA8, G8, DXT1, DXT5, BC4, BC5 and BC7 pixels from the package or its matching bulk chunk in the same container. It exports the first readable mip within 4,096 pixels per side and records its level, dimensions and color space. The job report shows how many PNGs were converted and why recognized textures were skipped. Use **Показать в индексе** to open the exported PNG. Selective package export includes the PNG and its native inputs. Unversioned properties and virtual textures remain pending.

Stock UE5.3 and 5.4 Zen `SoundWave` packages with versioned properties can publish PCM WAV and Vorbis Ogg. The worker reads nonstreaming payloads and reassembles streaming audio from inline data and verified companion chunks in the same container. Published audio keeps its encoded bytes and can play from **Показать в индексе**. The manifest records channels, sample rate, frame count and the source package. Selective export includes usable audio and its native inputs. Unsupported codecs, nonempty UE5.4 cue points and missing bulk data are reported separately.

Stock UE5.3 and 5.4 Zen `StaticMesh` packages with versioned properties can produce a glTF/BIN pair and a GLB preview for each available render LOD. The models retain UV sets, vertex colors, normals and material slot names. Select **FBX** or pass `--fbx` to `unreal-extract` to also convert through installed Blender. Use **Показать в индексе** to open a GLB. The job report lists missing LODs. Nanite cluster geometry and skeletal assets still require separate decoding. The source TOC and partitions stay in place.

For supported IoStore meshes with an owned BodySetup, the importer publishes boxes, spheres, capsules and convex hulls independently of the available render LODs. Open the separate collision GLB from **Показать в индексе**. Its companion `collision.json` retains the shapes and settings in Unreal coordinates. Selective model export includes both files with the native inputs. Complex triangle collision and cooked Chaos payloads remain in the original chunks. [Unreal Engine 5.4 BodySetup](https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/BodySetup?application_version=5.4).

Versioned stock Zen `Material` and `MaterialInstanceConstant` exports can produce a JSON description with available texture, scalar and color parameters. When the mesh slot, material and texture resolve within the same container and the material records verify UV0, recognized Base Color, Emissive, normal and packed surface textures can appear in the GLB. The job report lists material conversion counts. Selective export includes resolved materials and textures, plus their native inputs. Reconstructing the full shader graph requires separate processing.

```sh
npm run cli -- package-inspect "/absolute/path/example.utoc" --json
npm run cli -- package-import "/absolute/path/example.utoc" --json
npm run cli -- unreal-extract "/absolute/path/example.utoc" --inspect --json
npm run cli -- unreal-extract "/absolute/path/example.utoc" --fbx --json
```

Set `ASSET_VIEWER_UNITY` or `ASSET_VIEWER_BLENDER` to an absolute executable path. Set `ASSET_VIEWER_UNITY_ROOTS` or `ASSET_VIEWER_UNREAL_ROOTS` to absolute installation directories using the operating system's PATH separator. Start or restart the app with those settings.

On Windows, the app also reads Epic Launcher item manifests for Unreal installations outside the standard folders. In **Settings → Engine manager**, select **Choose Unreal Editor file…** to save a local path manually. Select `UnrealEditor.exe` or `UnrealEditor-Cmd.exe` from the installed engine. The app verifies its version and commandlet. **Clear Unreal Editor path** returns to automatic discovery.

## Generate model thumbnails

In an indexed GLB, glTF, binary VRM or polygonal OBJ card, click **Создать миниатюру**. Generation runs in the background and uses the model's base geometry and glTF base colors at 160 × 160 pixels. The renderer supports triangle meshes within its size and complexity limits. Texture maps, animation, skinning, morphs, sparse accessors and Draco or meshopt compression are outside its support. Use **Открыть во вьювере** for interactive inspection.

When a source or geometry buffer changes, scan the library again and request a new thumbnail. Use **Кэш миниатюр** in the index to view usage or clear generated images. The cache defaults to 64 MiB, with an inactivity limit of 30 days. Set `ASSET_VIEWER_THUMBNAIL_CACHE_BYTES` to a byte limit of at least 131072 before launching. Clearing the thumbnail cache leaves asset files and index metadata in place.

```sh
npm run cli -- preview <asset-id> --dry-run --json
npm run cli -- preview <asset-id> --json
npm run cli -- jobs --type thumbnail --json
npm run cli -- thumbnail-cache --clear --dry-run --json
```

The default CLI preview command waits for the PNG and prints its cache path. Use `--status` to query without submitting, or `--queue` to submit for the running browser server or desktop app.

## Watch for changes

Select a library in **Индекс** and turn on **Следить за папкой**. This setting is off by default and applies to the selected library. Asset Viewer groups nearby changes into a scan. It keeps existing metadata and history when it can identify a moved file. Deletions mark files missing in the index and retain their metadata and history.

Watching runs while Asset Viewer or its local server is open. On startup, watched libraries are reconciled to catch changes made while it was closed. An incremental check runs every 15 minutes to catch missed notifications. These scans reuse existing hashes for files with matching fingerprints. Click the same button to turn watching off. **Пересканировать** remains available.

Use `npm run cli -- libraries` to find the library ID. Set its preference with `npm run cli -- watch <library-id> on` or `npm run cli -- watch <library-id> off`. The running server picks up CLI changes within a few seconds.

## Inspect a model and its textures

Select a result in **Индекс** and expand **Технический анализ**. For glTF 2.0, GLB, binary VRM and polygonal OBJ you can see geometry counts and known bounds, UVs, materials, texture dependencies, animation or skin information, and LOD and collision hints. LOD and collision hints can come from names. glTF bounds enclose the static scene using the position accessor bounds and node transforms. Bounds for skinned, morphed or instanced geometry may be unknown. OBJ triangle counts describe the triangulation of authored polygon faces. [glTF 2.0 accessor bounds](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#accessors-bounds)

Texture dimensions come from supported headers in PNG, JPEG, GIF, WebP, DDS and KTX2. Dependencies show whether each file is indexed, embedded, unavailable or external. An unavailable entry describes the current index snapshot. A manual or watched scan updates that snapshot. For older libraries, run **Пересканировать** to backfill analysis data. **Открыть во вьювере** remains available for supported preview formats.

To get the same report as JSON, use `npm run cli -- inspect <asset-id> --json`.

## Check against project budgets

In an asset's index card, select a profile under **Проверка по профилю**. Mobile Game, Desktop Game, Stylized Game, Realistic Game and VR have editable starting budgets. Custom Project starts empty. Set each budget through **Изменить пороги**. Leave a limit blank to skip that check. **Восстановить исходные** restores the selected profile's starting values.

The report explains each result and displays measured values beside thresholds. Size checks compare the largest side of the reported bounding box in source units. Texture budgets check the largest known pixel dimension. A texture with unknown dimensions leaves the check unknown unless another measured texture already exceeds the limit. Dependency checks use the index snapshot and leave externally referenced or unconfirmed files unknown. A structure check reports issues the analyzer found in the source sections it supports.

```sh
npm run cli -- profiles --json
npm run cli -- profile custom-project --set-json '{"maxTriangles":12000,"maxTextureEdge":2048,"requireUV":true}'
npm run cli -- inspect <asset-id> --profile custom-project --json
npm run cli -- profile custom-project --reset
```

Threshold updates through `--set-json` replace the saved limits for the selected profile.

## Data, backups and export

On Windows, the database, backups and imports live under `%APPDATA%\AssetViewer`. Demo assets and cache data live under `%LOCALAPPDATA%\AssetViewer`. Other platforms use their application data and cache directories. `ASSET_VIEWER_DATA_DIR` overrides data paths with an absolute directory for source or desktop sessions. SQLite backups contain index data. Keep a separate copy of the import directory when backing up extracted files.

```sh
npm run cli -- doctor
npm run cli -- backup
node scripts/asset-viewer.mjs export > asset-metadata.json
```

If a database cannot open, keep the file and its SQLite sidecars for recovery. To try a backup, close Asset Viewer and copy the backup into a new isolated data directory as `index.sqlite`. Launch with `ASSET_VIEWER_DATA_DIR` set to that directory, check the data and run `doctor`. This is a manual recovery workflow.
