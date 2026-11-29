import { existsSync } from 'node:fs'
import { AssetIndex, IndexInputError } from '../index/asset-index.mjs'
import { fileInfo, ScanChangeError } from '../files/asset-files.mjs'
import { IndexConflictError } from '../index/index-errors.mjs'
import { LibraryWatcher } from '../processing/library-watcher.mjs'
import { qualityFields } from '../analysis/quality-profiles.mjs'
import { ProcessingWorker } from '../processing/processing-worker.mjs'
import { ThumbnailCache } from '../thumbnails/thumbnail-cache.mjs'
import { assetThumbnail } from '../thumbnails/thumbnail-service.mjs'
import { packageRoutes } from './package-routes.mjs'
import { packageManifestPage } from '../packages/manifest-page.mjs'
import { exportPackageResult } from '../packages/export/publish.mjs'
import { engineInventory } from '../engines/inventory.mjs'
import { FolderRunWorker } from '../packages/folder-processing/runner.mjs'
import { prepareFolderRun } from '../packages/folder-processing/source.mjs'
import { folderRunSummary } from '../packages/folder-processing/state.mjs'
import { sharedDirectoryAvailable } from '../packages/storage/shared.mjs'
import { assetGroup, assetGroupDocument } from '../catalog/relations/asset-group.mjs'
import { semanticRoutes } from './semantic-routes.mjs'
import { similarityRoute, similarAssetRoute } from './similarity-routes.mjs'
import { AutomationCoordinator } from '../processing/automation/coordinator.mjs'
import { automationRoute } from './automation-routes.mjs'
import { projectRoute } from './project-routes.mjs'
import { visionRoutes } from './vision-routes.mjs'
import { diagnosticsRoutes } from './diagnostics-routes.mjs'
import { planShortlist } from '../catalog/assistant/shortlist.mjs'
import { assistantVisualReport } from '../catalog/assistant/visual-report.mjs'
import { prepareDefoldPackage } from '../catalog/projects/handoff/package.mjs'

export function indexRoutes({ paths, ignoredWatchPaths = [], exportProtectedRoots = [],
  json, body, allowsWrite, openFolder, invalidateFolder, viewerFile, desktop = false }) {
  const { database, thumbnails: thumbnailDirectory, imports: importDirectory } = paths
  let pendingIndex
  let worker
  let thumbnails
  let importer
  let watcher
  let folderWorker
  let automation
  const cache = new ThumbnailCache(thumbnailDirectory)
  const shutdown = new AbortController()
  const semantic = semanticRoutes({ json, body, signal: shutdown.signal })
  const vision = visionRoutes(cache, { json, body, signal: shutdown.signal })
  const diagnostics = diagnosticsRoutes(paths, cache, { json, signal: shutdown.signal })
  const packages = packageRoutes({ json, body, shutdown: shutdown.signal, ignoredPaths: ignoredWatchPaths,
    wake: () => importer?.wake() })
  let currentInventory

  function openIndex() {
    return pendingIndex ??= AssetIndex.open(database).then(index => {
      if (!shutdown.signal.aborted) {
        const queuePackages = () => {
          if (index.jobs.refillWatchedImports(ignoredWatchPaths)) importer?.wake()
        }
        worker = new ProcessingWorker(index, {
          onScanComplete(id) {
            invalidateFolder(id)
            queuePackages()
          },
        })
        thumbnails = new ProcessingWorker(index, { type: 'thumbnail', cache })
        importer = new ProcessingWorker(index, { type: 'package-import', importDirectory,
          onImportComplete: () => worker.wake(), onImportSettled: queuePackages })
        watcher = new LibraryWatcher(index, () => worker.wake(), { ignoredPaths: ignoredWatchPaths, onRefresh: queuePackages })
        automation = new AutomationCoordinator(index, ignoredWatchPaths, { importDirectory, protectedRoots: exportProtectedRoots })
        if (desktop) {
          folderWorker = new FolderRunWorker(index, { signal: shutdown.signal, importDirectory,
            protectedRoots: exportProtectedRoots, ignoredPaths: ignoredWatchPaths,
            wakeImport: () => importer.wake(), wakeScan: () => worker.wake() })
          folderWorker.wake()
        }
        void cache.maintain().catch(error => console.error('Thumbnail cache:', error.message))
      }
      return index
    }).catch(error => {
      pendingIndex = undefined
      throw error
    })
  }

  async function handle(request, response, path) {
    const [, , , resource, id, action, extra] = path.split('/')
    const params = new URL(request.url, 'http://127.0.0.1').searchParams
    const method = request.method
    if (extra !== undefined || !['GET', 'POST'].includes(method)) return json(response, 404, { error: 'Маршрут отсутствует.' })
    if (method === 'POST' && !allowsWrite(request)) return json(response, 403, { error: 'Недопустимый источник запроса' })

    if (shutdown.signal.aborted) return json(response, 503, { error: 'Сервер завершает работу.' })
    if (resource === 'diagnostics' && !action) return diagnostics.handle(request, response, id)
    if (method === 'GET' && resource === 'engines' && !id && !action) {
      currentInventory ??= engineInventory().finally(() => { currentInventory = null })
      return json(response, 200, await currentInventory)
    }
    const packageAction = method === 'POST' && resource === 'packages' && !action &&
      ['inspect', 'import', 'folder'].includes(id) ? id : null
    let index
    try {
      if (packageAction !== 'folder') index = await openIndex()
    } catch (error) {
      console.error('Asset index:', error.message)
      return json(response, 503, { error: 'Индекс недоступен. Проверьте каталог данных и резервные копии.' })
    }
    try {
      if (packageAction) return await packages(index, request, response, packageAction)
      if (resource === 'settings' && !id && !action) {
        return json(response, 200, method === 'GET' ? index.settings.get() : index.settings.save(await body(request).catch(() => null)))
      }
      if (resource === 'semantic' && !action) return await semantic.handle(index, request, response, id, params.get('library'))
      if (resource === 'projects') return await projectRoute(index, request, response, id, action, params, {
        json, body, importDirectory, protectedRoots: exportProtectedRoots, signal: shutdown.signal,
      })
      if (method === 'POST' && resource === 'assistant' && !id && !action) {
        return json(response, 200, await planShortlist(index, await body(request).catch(() => null), { signal: shutdown.signal }))
      }
      if (method === 'GET' && resource === 'assistant' && id === 'visual-report' && !action) {
        const result = await assistantVisualReport(index, { asset: params.get('asset'), project: params.get('project'),
          revision: params.get('revision'), language: params.get('language') ?? undefined })
        return json(response, result ? 200 : 404, result ?? {
          error: 'Ассет недоступен в подборе.', code: 'assistant-report-unavailable',
        })
      }
      if (resource === 'automation') {
        return await automationRoute(index, request, response, id, action, params, {
          json, body, ignoredPaths: ignoredWatchPaths, protectedRoots: exportProtectedRoots,
          refresh: () => { watcher?.refresh(); automation?.wake() },
        })
      }
      if (resource === 'similarity' && !action) {
        return await similarityRoute(index, request, response, id, params, { json, body, wake: () => thumbnails?.wake() })
      }
      if (resource === 'assets' && id && action === 'similar' && method === 'GET') {
        return await similarAssetRoute(index, response, id, params, json)
      }
      if (resource === 'assets' && id && action === 'vision') {
        return await vision.handle(index, request, response, id, params)
      }
      if (resource === 'folder-run' && desktop) {
        if (method === 'GET' && !id && !action) return json(response, 200, { run: folderRunSummary(index.folderRuns.get(), index.jobs) })
        if (method === 'POST' && !id && !action) {
          const input = await body(request).catch(() => null)
          const ignored = [...ignoredWatchPaths, ...index.packageStorage.paths()]
          const roots = [...exportProtectedRoots, ...ignored, ...index.libraries().map(library => library.root)]
          const run = index.folderRuns.start(await prepareFolderRun(input, roots, ignored))
          folderWorker.wake()
          return json(response, 202, { run: folderRunSummary(run, index.jobs) })
        }
      }
      if (method === 'GET' && resource === 'libraries' && !id) return json(response, 200, { libraries: index.libraries() })
      if (method === 'GET' && resource === 'overview' && !id && !action) return json(response, 200, index.overview())
      if (method === 'GET' && resource === 'queue' && !id && !action) {
        return json(response, 200, index.jobs.queuePage({ type: params.get('type'), state: params.get('state'), jobId: params.get('job'),
          limit: Number(params.get('limit') ?? 25), offset: Number(params.get('offset') ?? 0) }))
      }
      if (method === 'POST' && resource === 'libraries' && !id) {
        const input = await body(request).catch(() => null)
        return json(response, 201, { library: await index.connect(input?.path) })
      }
      if (method === 'POST' && resource === 'libraries' && id && ['scan', 'jobs'].includes(action)) {
        const job = index.jobs.enqueue(id)
        if (!job) return json(response, 400, { error: 'Библиотека не подключена.' })
        worker?.wake()
        if (action === 'jobs') return json(response, 202, { job })
        const finished = await worker?.wait(job.id, shutdown.signal)
        if (finished?.status === 'completed') return json(response, 200, finished.result)
        return json(response, 409, { error: finished?.error ?? 'Сканирование прервано.', job: finished })
      }
      if (method === 'POST' && resource === 'libraries' && action === 'disconnect') {
        const disconnected = index.disconnect(id)
        watcher?.refresh()
        invalidateFolder(id)
        return json(response, 200, { disconnected })
      }
      if (method === 'POST' && resource === 'libraries' && ['watch', 'package-watch'].includes(action)) {
        const input = await body(request).catch(() => null)
        const library = action === 'watch' ? index.setWatching(id, input?.enabled) :
          index.setPackageWatching(id, input?.enabled, [...ignoredWatchPaths, ...index.packageStorage.paths()], input?.format)
        watcher?.refresh()
        return json(response, 200, { library })
      }
      if (resource === 'jobs') {
        if (method === 'GET' && !id) {
          const limit = Number(params.get('limit') ?? 50)
          const offset = Number(params.get('offset') ?? 0)
          const type = params.get('type')
          if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200 || !Number.isSafeInteger(offset) || offset < 0 ||
              (type !== null && !['scan', 'thumbnail', 'package-import'].includes(type))) {
            return json(response, 400, { error: 'Недопустимые параметры страницы.' })
          }
          return json(response, 200, { jobs: index.jobs.list({ libraryId: params.get('library'), type, limit, offset }) })
        }
        if (method === 'GET' && id && !action) {
          const job = index.jobs.get(id)
          if (job) return json(response, 200, { job })
        }
        if (method === 'GET' && id && action === 'manifest') {
          const page = await packageManifestPage(importDirectory, index.jobs.get(id),
            Number(params.get('offset') ?? 0), Number(params.get('limit') ?? 50))
          if (page) return json(response, 200, page)
        }
        if (method === 'POST' && id && ['export-plan', 'export'].includes(action)) {
          const roots = [...exportProtectedRoots, ...index.libraries().map(library => library.root)]
          const input = await body(request).catch(() => null)
          const result = await exportPackageResult(importDirectory, roots, index.jobs.get(id), input,
            { preview: action === 'export-plan', signal: shutdown.signal, jobSource: index.jobs.importSource(id) })
          if (result) return json(response, action === 'export-plan' ? 200 : 201, result)
        }
        if (method === 'POST' && id && action === 'prepare-defold') {
          const result = await prepareDefoldPackage(index, id, importDirectory, shutdown.signal)
          return json(response, result.reused ? 200 : 201, result)
        }
        if (method === 'POST' && id && action === 'cancel') {
          const job = index.jobs.cancel(id)
          if (job) return json(response, 200, { job })
        }
        if (method === 'POST' && id && (action === 'pause' || action === 'resume')) {
          const pause = action === 'pause'
          const job = pause ? index.jobs.pauseImport(id) : index.jobs.resumeImport(id)
          if (!job) return json(response, 409, { error: pause ? 'Импорт недоступен для паузы.' : 'Импорт недоступен для продолжения.' })
          if (!pause) importer?.wake()
          return json(response, 202, { job })
        }
        if (method === 'POST' && id && action === 'retry') {
          const job = index.jobs.retry(id)
          if (!job) return json(response, 409, { error: 'Задание недоступно для повторного запуска.' })
          if (job.type === 'thumbnail') thumbnails?.wake()
          else if (job.type === 'package-import') importer?.wake()
          else worker?.wake()
          return json(response, 202, { job })
        }
      }
      if (resource === 'thumbnail-cache') {
        if (method === 'GET' && !id) return json(response, 200, await cache.usage())
        if (method === 'POST' && id === 'clear' && !action) return json(response, 200, await cache.clear())
      }
      if (resource === 'assets' && id && action === 'thumbnail') {
        const preview = await assetThumbnail(index, cache, id, { enqueue: method === 'POST', verified: params.get('verified') === '1' })
        if (!preview) return json(response, 404, { error: 'Ассет недоступен.' })
        const { status, key, job, format, size } = preview
        if (method === 'POST' && job) thumbnails?.wake()
        const url = status === 'available' ? '/api/index/assets/' + id + '/thumbnail-image?v=' + key : undefined
        return json(response, method === 'POST' && job ? 202 : 200, { status, job, format, size, url })
      }
      if (resource === 'assets' && id && action === 'thumbnail-image' && method === 'GET') {
        const preview = await assetThumbnail(index, cache, id)
        if (preview?.status === 'available' && params.get('v') === preview.key) {
          const image = await cache.read(preview.key)
          if (image) {
            response.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': image.length, 'Cache-Control': 'no-store' })
            return response.end(image)
          }
        }
      }
      if (method === 'GET' && resource === 'search' && !id) {
        return json(response, 200, index.search({
          q: params.get('q') ?? '', libraryId: params.get('library'), kind: params.get('kind'),
          mode: params.get('mode') ?? undefined,
          limit: Number(params.get('limit') ?? 50), offset: Number(params.get('offset') ?? 0),
        }))
      }
      if (method === 'GET' && resource === 'duplicates' && !id) {
        return json(response, 200, { groups: index.duplicates(Number(params.get('limit') ?? 50), Number(params.get('offset') ?? 0)) })
      }
      if (resource === 'quality-profiles' && !action) {
        if (method === 'GET' && !id) return json(response, 200, { profiles: index.qualityProfiles.list(), fields: qualityFields })
        if (method === 'POST' && id) {
          const profile = index.qualityProfiles.update(id, await body(request).catch(() => null))
          return json(response, 200, { profile })
        }
      }
      if (method === 'POST' && resource === 'assets' && id === 'batch' && !action) {
        return json(response, 200, index.updateAssets(await body(request).catch(() => null)))
      }
      if (resource === 'assets' && id && !action) {
        if (method === 'POST') return json(response, 200, { asset: index.updateAsset(id, await body(request).catch(() => null)) })
        const details = index.inspect(id, { profileId: params.get('profile') ?? undefined })
        if (details) return json(response, 200, details)
      }
      if (method === 'GET' && resource === 'assets' && id && ['related', 'related-document'].includes(action)) {
        const options = { importDirectory, signal: shutdown.signal }
        const value = action === 'related'
          ? await assetGroup(index, id, options) : await assetGroupDocument(index, id, params.get('path'), options)
        if (value) return json(response, 200, value)
      }
      if (method === 'GET' && resource === 'viewer' && id && action) {
        const source = viewerFile(id, action)
        const [record] = source ? index.assetPaths(source.libraryId, [source.path]) : []
        const group = record && await assetGroup(index, record.id, {
          importDirectory, libraryIds: [source.libraryId], signal: shutdown.signal,
        })
        if (group) return json(response, 200, group)
        return json(response, 404, { error: 'Ассет недоступен в индексе.', code: 'viewer-asset-unavailable' })
      }
      if (method === 'POST' && resource === 'assets' && id && action === 'open') {
        const asset = index.asset(id)
        const scope = asset && index.libraryStorage(asset.libraryId)
        if (!asset || asset.missingSince || (scope && !sharedDirectoryAvailable(scope)) || !await fileInfo(asset.root, asset.path)) {
          return json(response, 404, { error: 'Исходный файл недоступен.', code: 'asset-source-unavailable' })
        }
        const folder = await openFolder(asset, scope)
        const file = folder.files.get(asset.path)
        if (file) {
          const pack = [...folder.packs.values()].find(pack => pack.files.includes(file))
          return json(response, 200, { folder: folder.info, groupId: pack.summary.id, fileId: file.id, assetId: asset.id })
        }
      }
      return json(response, 404, { error: 'Запись или маршрут отсутствуют.' })
    } catch (error) {
      if (shutdown.signal.aborted) return json(response, 503, { error: 'Сервер завершает работу.' })
      if (error instanceof IndexInputError || error instanceof IndexConflictError) {
        return json(response, error instanceof IndexInputError ? 400 : 409, {
          error: error.message, code: error.code, details: error.details,
        })
      }
      if (error instanceof ScanChangeError) return json(response, 409, { error: error.message })
      if (['EACCES', 'EPERM', 'ENOENT', 'ENOTDIR'].includes(error.code)) {
        return json(response, 409, { error: 'Каталог или файл недоступен. Проверьте путь и повторите операцию.', code: 'file-unavailable' })
      }
      throw error
    }
  }

  return {
    handle,
    startExisting() {
      if (existsSync(database)) void openIndex().catch(error => console.error('Asset index:', error.message))
    },
    abort() {
      shutdown.abort()
      void automation?.stop()
      void watcher?.stop()
      void worker?.stop()
      void thumbnails?.stop()
      void importer?.stop()
    },
    async close() {
      const index = await pendingIndex
      await automation?.stop()
      await semantic.stop()
      await vision.stop()
      await diagnostics.stop()
      await folderWorker?.stop()
      await watcher?.stop()
      await importer?.stop()
      await worker?.stop()
      await thumbnails?.stop()
      await index?.close()
    },
  }
}
