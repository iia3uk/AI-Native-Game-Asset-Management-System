#!/usr/bin/env node
import { existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { AssetIndex, IndexInputError } from '../core/index/asset-index.mjs'
import { discoverAssets, folderPath } from '../core/files/asset-files.mjs'
import { dataPaths } from '../core/config/data-paths.mjs'
import { ProcessingWorker } from '../core/processing/processing-worker.mjs'
import { ThumbnailCache } from '../core/thumbnails/thumbnail-cache.mjs'
import { assetThumbnail } from '../core/thumbnails/thumbnail-service.mjs'
import { inspectPackage, packageOptions } from '../core/packages/dispatch.mjs'
import { importSource } from '../core/packages/source.mjs'
import { importUnityBundle } from '../core/packages/unity/bundle/import.mjs'
import { engineInventory } from '../core/engines/inventory.mjs'
import { readDefoldProject } from '../core/engines/defold/project.mjs'
import { installLocalDefoldHandoff, installLocalIndexedDefoldAsset, installLocalIndexedDefoldCollection,
  withEditorCatalog } from './cli/defold-install.mjs'
import { inspectUnreal } from '../core/packages/unreal/inspect.mjs'
import { exportUnrealWithEditor } from '../core/packages/unreal/export.mjs'
import { extractUnrealPak } from '../core/packages/unreal/pak/import.mjs'
import { processIoStore } from '../core/packages/unreal/iostore/import.mjs'
import { isIoStorePath } from '../core/packages/unreal/iostore/source.mjs'
import { runPackageFolder } from './cli/package-folder.mjs'
import { cliExportRoots, runPackageExport } from './cli/package-export.mjs'
import { assetGroup, assetGroupDocument } from '../core/catalog/relations/asset-group.mjs'
import { semanticCatalog } from '../core/catalog/embeddings/search.mjs'
import { queueSimilarity, similarAssets, similarityBatch } from '../core/catalog/similarity/catalog.mjs'
import { waitForAutomation } from './cli/automation.mjs'
import { automationPreset } from '../core/processing/automation/preset.mjs'
import { automationDefold } from '../core/processing/automation/defold.mjs'
import { saveAutomation } from '../core/processing/automation/defold-destination.mjs'
import { runProjectCommand } from './cli/projects.mjs'
import { visionCatalog } from '../core/catalog/vision/catalog.mjs'

const string = { type: 'string' }
const flag = { type: 'boolean' }
const paging = { limit: string, offset: string }
const jobActions = { cancel: 'cancel', retry: 'retry', pause: 'pauseImport', resume: 'resumeImport' }
const commands = {
  libraries: { args: [], options: {} },
  connect: { args: ['absolute-path'], options: { 'dry-run': flag } },
  scan: { args: ['library-id'], options: { 'dry-run': flag } },
  watch: { args: ['library-id', 'on|off'], options: {} },
  'watch-packages': { args: ['library-id', 'on|off'], options: { format: string } },
  search: { args: ['query?'], options: { ...paging, library: string, kind: string, hash: string, smart: flag,
    semantic: flag, 'allow-remote': flag } },
  'embedding-status': { args: ['library-id?'], options: {} },
  'embedding-index': { args: ['library-id'], options: { limit: string, 'allow-remote': flag } },
  inspect: { args: ['asset-id'], options: { profile: string } },
  related: { args: ['asset-id'], options: { document: string } },
  preview: { args: ['asset-id'], options: { 'dry-run': flag, queue: flag, status: flag, verified: flag } },
  'vision-status': { args: ['asset-id'], options: { language: string } },
  vision: { args: ['asset-id'], options: { language: string, 'allow-remote': flag, refresh: flag } },
  jobs: { args: ['job-id?'], options: { ...paging, library: string, type: string,
    ...Object.fromEntries(Object.keys(jobActions).map(action => [action, flag])) } },
  'package-inspect': { args: ['absolute-path'], options: {} },
  'package-folder': { args: ['absolute-folder'], options: { import: flag, export: string,
    mode: string, 'unity-version': string, 'unreal-version': string } },
  'package-import': { args: ['absolute-path'], options: { 'dry-run': flag, queue: flag, export: string,
    mode: string, 'unity-version': string, 'unreal-version': string } },
  'package-export': { args: ['job-id', 'destination'], options: { asset: string, 'plan-key': string } },
  'unity-bundle': { args: ['absolute-path'], options: { inspect: flag, fbx: flag } },
  'unreal-inspect': { args: ['absolute-path'], options: {} },
  'unreal-export': { args: ['absolute-path'], options: { 'unreal-version': string } },
  'unreal-extract': { args: ['absolute-path'], options: { inspect: flag, fbx: flag } },
  engines: { args: [], options: { 'unity-project': string, 'unreal-project': string } },
  'defold-project': { args: ['absolute-game.project'], options: {} },
  'defold-install': { args: ['absolute-handoff-folder', 'absolute-game.project?'],
    options: { asset: string, 'plan-key': string, 'editor-version': string, 'editor-sha1': string } },
  'defold-import-asset': { args: ['asset-id', 'absolute-game.project?'],
    options: { 'plan-key': string, 'editor-version': string, 'editor-sha1': string } },
  'defold-collections': { args: [], options: { offset: string } },
  'defold-import-collection': { args: ['project-id', 'collection-id', 'absolute-game.project?'],
    options: { 'plan-key': string, 'editor-version': string, 'editor-sha1': string } },
  'thumbnail-cache': { args: [], options: { clear: flag, 'dry-run': flag } },
  profiles: { args: [], options: {} },
  profile: { args: ['profile-id'], options: { 'set-json': string, reset: flag } },
  duplicates: { args: [], options: { ...paging, mode: string, library: string } },
  similar: { args: ['asset-id'], options: { limit: string, library: string } },
  'similarity-build': { args: ['library-id'], options: { limit: string, after: string, queue: flag } },
  'automation-status': { args: ['library-id'], options: {} },
  'automation-preset': { args: ['library-id'], options: {} },
  'automation-set': { args: ['library-id'], options: { 'set-json': string } },
  'automation-run': { args: ['library-id'], options: { queue: flag } },
  'automation-retry': { args: ['run-id'], options: { queue: flag } },
  'automation-cancel': { args: ['run-id'], options: {} },
  'automation-jobs': { args: ['run-id'], options: paging },
  'automation-defold': { args: ['completed-run-id'], options: { destination: string } },
  projects: { args: [], options: paging },
  project: { args: ['project-id'], options: {} },
  'project-save': { args: ['project-id?'], options: { 'set-json': string } },
  'project-collection': { args: ['project-id', 'name'], options: {} },
  'project-members': { args: ['project-id', 'collection-id'], options: { ...paging, add: string, remove: string } },
  'project-recommend': { args: ['project-id', 'query?'], options: { type: string, limit: string } },
  'project-shortlist': { args: ['project-id', 'brief'], options: { 'visual-reports': flag } },
  'project-export-plan': { args: ['project-id', 'collection-id'], options: paging },
  'project-handoff': { args: ['project-id', 'collection-id'], options: { destination: string, 'plan-key': string } },
  'project-from-package': { args: ['completed-package-job-id'], options: {} },
  export: { args: [], options: { library: string } },
  doctor: { args: [], options: {} },
  backup: { args: [], options: { 'dry-run': flag } },
  mcp: { args: [], options: {} },
}

function help() {
  console.log('Asset Viewer CLI\n\nUsage: asset-viewer <command> [arguments] [--json]\n\nCommands')
  for (const [name, { args, options }] of Object.entries(commands)) {
    const flags = Object.entries(options).map(([key, value]) => '[--' + key + (value.type === 'string' ? ' value]' : ']'))
    const syntax = args.map(arg => arg.endsWith('?') ? '[' + arg.slice(0, -1) + ']' : '<' + arg + '>')
    console.log('  ' + [name, ...syntax, ...flags].join(' '))
  }
}

function page(values) {
  const integer = (value, fallback) => {
    if (value === undefined) return fallback
    if (!/^\d+$/.test(value)) throw new IndexInputError('Expected an integer for limit or offset.')
    return Number(value)
  }
  return { limit: integer(values.limit, 50), offset: integer(values.offset, 0) }
}

function print(data, json) {
  if (json) console.log(JSON.stringify(data))
  else if (Array.isArray(data)) console.table(data)
  else console.dir(data, { depth: 4, colors: Boolean(process.stdout.isTTY) })
}

async function preview(index, cache, id, values) {
  const enqueue = !values['dry-run'] && !values.status
  let result = await assetThumbnail(index, cache, id, { enqueue, verified: values.verified })
  if (!result) throw new IndexInputError('Asset unavailable.')
  if (values['dry-run']) return { dryRun: true, ...result }
  if (values.status || values.queue || !result.job) return result
  const finished = await waitForJob(index, result.job.id, { type: 'thumbnail', cache })
  result = await assetThumbnail(index, cache, id, { verified: values.verified })
  return { ...result, job: finished }
}

async function waitForJob(index, id, options, signal) {
  const worker = new ProcessingWorker(index, { ...options, targetId: id })
  const stop = new AbortController()
  const abort = () => stop.abort()
  const events = signal ? [] : ['SIGINT', 'SIGTERM']
  for (const event of events) process.once(event, abort)
  try {
    return await worker.wait(id, signal ?? stop.signal)
  } finally {
    await worker.stop()
    for (const event of events) process.off(event, abort)
  }
}

async function waitForImport(index, id, importDirectory, signal) {
  const job = await waitForJob(index, id, { type: 'package-import', importDirectory }, signal)
  signal?.throwIfAborted()
  const scan = job.result?.scanJobId ? await waitForJob(index, job.result.scanJobId, { type: 'scan' }, signal) : null
  if (job.status !== 'completed' || (scan && scan.status !== 'completed')) process.exitCode = 1
  return { job, scan }
}

async function runPackageOperation(paths, label, operation) {
  const stop = new AbortController()
  const abort = () => stop.abort()
  for (const event of ['SIGINT', 'SIGTERM']) process.once(event, abort)
  try {
    const report = await operation({ directory: paths.imports, signal: stop.signal })
    if (!report.output || report.status === 'no-compatible-inputs') {
      if (report.status !== 'completed') process.exitCode = 1
      return report
    }
    const index = await AssetIndex.open(paths.database)
    try {
      const library = index.registerLibrary(report.output, label + ' · ' + report.sourceName)
      return { ...report, library, scan: await index.scan(library.id, { signal: stop.signal }) }
    } finally {
      await index.close()
    }
  } finally {
    for (const event of ['SIGINT', 'SIGTERM']) process.off(event, abort)
  }
}

async function execute(index, paths, command, [input, setting], values) {
  if (command === 'projects' || command === 'project' || command.startsWith('project-')) {
    return runProjectCommand(index, paths, command, input, setting, values, page)
  }
  switch (command) {
    case 'libraries': return index.libraries()
    case 'connect': return index.connect(input)
    case 'watch': return index.setWatching(input, setting === 'on')
    case 'watch-packages': return index.setPackageWatching(input, setting === 'on', [paths.cache, paths.backups, paths.imports], values.format)
    case 'scan': {
      if (!values['dry-run']) return index.scan(input)
      const library = index.libraries().find(library => library.id === input)
      if (!library) throw new IndexInputError('Unknown connected library ID.')
      let files = 0
      let bytes = 0
      for await (const file of discoverAssets(library.root, { strict: true })) {
        files++
        bytes += file.info.size
      }
      return { dryRun: true, files, bytes }
    }
    case 'search': {
      if (!values.semantic) return index.search({ q: input, mode: values.smart ? 'smart' : 'text', kind: values.kind,
        libraryId: values.library, hash: values.hash, ...page(values) })
      if (values.smart || values.hash !== undefined || values.offset !== undefined) {
        throw new IndexInputError('Use --semantic without --smart, --hash, or --offset.')
      }
      return semanticCatalog(index).search({ q: input, libraryId: values.library, kind: values.kind,
        limit: page(values).limit, allowRemote: values['allow-remote'] })
    }
    case 'embedding-status': return semanticCatalog(index).status(input)
    case 'embedding-index': return semanticCatalog(index).build({ libraryId: input,
      limit: values.limit === undefined ? undefined : page(values).limit, allowRemote: values['allow-remote'] })
    case 'profiles': return index.qualityProfiles.list()
    case 'profile': {
      const profile = index.qualityProfiles.get(input)
      if (values.reset) return index.qualityProfiles.update(input, { revision: profile.revision, reset: true })
      if (values['set-json'] === undefined) return profile
      let limits
      try { limits = JSON.parse(values['set-json']) } catch { throw new IndexInputError('Profile limits must be valid JSON.') }
      return index.qualityProfiles.update(input, { revision: profile.revision, limits })
    }
    case 'inspect': {
      const details = index.inspect(input, { profileId: values.profile })
      if (!details) throw new Error('Asset unavailable.')
      return details
    }
    case 'related': {
      const options = { importDirectory: paths.imports }
      const value = values.document === undefined ? await assetGroup(index, input, options) :
        await assetGroupDocument(index, input, values.document, options)
      if (!value) throw new IndexInputError('Asset or related document unavailable.')
      return value
    }
    case 'preview': {
      const result = await preview(index, new ThumbnailCache(paths.thumbnails), input, values)
      if (!values['dry-run'] && !values.status && !['available', 'pending', 'running'].includes(result.status)) process.exitCode = 1
      return result
    }
    case 'package-export': return runPackageExport(index, paths, input, setting, values)
    case 'jobs': {
      if (input) {
        const action = Object.keys(jobActions).find(name => values[name])
        const job = action ? index.jobs[jobActions[action]](input) : index.jobs.get(input)
        if (!job) throw new IndexInputError('Job unavailable.')
        return job
      }
      const { limit, offset } = page(values)
      if (limit < 1 || limit > 200 || !Number.isSafeInteger(offset) ||
          (values.type !== undefined && !['scan', 'thumbnail', 'package-import'].includes(values.type))) {
        throw new IndexInputError('Invalid jobs page or type.')
      }
      return index.jobs.list({ type: values.type, libraryId: values.library, limit, offset })
    }
    case 'duplicates': {
      const { limit, offset } = page(values)
      if (values.mode || values.library) return index.similarity.groups({ mode: values.mode,
        libraryId: values.library, limit, offset })
      return index.duplicates(limit, offset)
    }
    case 'vision':
    case 'vision-status': {
      const vision = visionCatalog(index, new ThumbnailCache(paths.thumbnails))
      const language = values.language ?? 'ru'
      const allowRemote = values['allow-remote']
      const status = command === 'vision-status' || allowRemote ? await vision.status(input, { language }) : null
      const result = command === 'vision-status' ? status : await vision.analyze(input,
        { language, allowRemote, refresh: values.refresh, confirmation: status?.confirmation })
      if (!result) throw new IndexInputError('Asset unavailable.')
      return result
    }
    case 'similar': {
      const result = await similarAssets(index, input, { libraryId: values.library, limit: page(values).limit })
      if (!result) throw new IndexInputError('Asset unavailable.')
      return result
    }
    case 'similarity-build': {
      const { limit, offset: after } = page({ limit: values.limit ?? String(similarityBatch), offset: values.after })
      const batch = queueSimilarity(index, { libraryId: input, after, limit })
      if (values.queue || !batch.queued) return batch
      const cache = new ThumbnailCache(paths.thumbnails)
      const results = []
      for (const id of batch.jobIds) {
        const job = await waitForJob(index, id, { type: 'thumbnail', cache })
        results.push({ id, status: job.status, error: job.error })
      }
      if (results.some(job => job.status !== 'completed')) process.exitCode = 1
      return { ...batch, results }
    }
    case 'automation-status': return index.automations.status(input)
    case 'automation-preset': return automationPreset({ version: 1, settings: index.automations.status(input).settings })
    case 'automation-set': {
      let payload
      try { payload = JSON.parse(values['set-json']) } catch {
        throw new IndexInputError('Use --set-json with enabled, revision and either settings or preset.')
      }
      return saveAutomation(index, input, payload, [paths.cache, paths.backups, paths.imports], await cliExportRoots(paths))
    }
    case 'automation-run':
    case 'automation-retry': {
      const run = command === 'automation-run' ? index.automations.start(input) : index.automations.retry(input)
      if (values.queue) return run
      const finished = await waitForAutomation(index, paths, run)
      if (finished.phase !== 'complete') process.exitCode = 1
      return finished
    }
    case 'automation-cancel': return index.automations.cancel(input)
    case 'automation-jobs': {
      const { limit, offset } = page(values)
      return index.automations.jobs(input, limit, offset)
    }
    case 'automation-defold': {
      const result = await automationDefold(index, input, {
        importDirectory: paths.imports, destination: values.destination,
        protectedRoots: await cliExportRoots(paths), signal: AbortSignal.timeout(600_000),
      })
      if (result.issues.length) process.exitCode = 1
      return result
    }
    case 'export': return index.exportMetadata(values.library)
    case 'doctor': return { node: process.version, platform: process.platform, database: paths.database, ...index.integrity() }
    case 'backup': return { path: await index.backup(paths.backups) }
  }
}

async function main([command, ...args]) {
  if (!command || command === 'help' || command === '--help') return help()
  const spec = Object.hasOwn(commands, command) && commands[command]
  if (!spec) throw new IndexInputError('Unknown command. Run asset-viewer --help.')
  let parsed
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: { ...spec.options, json: flag, help: flag } })
  } catch (error) {
    throw new IndexInputError(error.message)
  }
  const { positionals, values } = parsed
  if (values.help) return help()
  const required = spec.args.filter(arg => !arg.endsWith('?')).length
  if (positionals.length < required || positionals.length > spec.args.length) {
    throw new IndexInputError('Incorrect arguments for ' + command + '. Run asset-viewer --help.')
  }
  const [input, setting] = positionals
  if (['watch', 'watch-packages'].includes(command) && !['on', 'off'].includes(setting)) {
    throw new IndexInputError('Use on or off to set library watching.')
  }
  const modifiesProfile = command === 'profile' && (values.reset || values['set-json'] !== undefined)
  if (command === 'profile' && values.reset && values['set-json'] !== undefined) {
    throw new IndexInputError('Use either --set-json or --reset.')
  }
  const paths = dataPaths()
  if (command === 'engines') return print(await engineInventory({
    unityProject: values['unity-project'], unrealProject: values['unreal-project'],
  }), values.json)
  if (command === 'defold-project') return print(await readDefoldProject(input, { signal: AbortSignal.timeout(30_000) }), values.json)
  if (command === 'defold-install') return print(await installLocalDefoldHandoff(paths, input, setting, {
    asset: values.asset, key: values['plan-key'], editorVersion: values['editor-version'], editorSha1: values['editor-sha1'],
  }), values.json)
  if (command === 'defold-import-asset') return print(await installLocalIndexedDefoldAsset(paths, input, setting, {
    key: values['plan-key'], editorVersion: values['editor-version'], editorSha1: values['editor-sha1'],
  }), values.json)
  if (command === 'defold-collections') return print(await withEditorCatalog(paths, index =>
    index.projects.defoldCollections({ offset: page(values).offset })), values.json)
  if (command === 'defold-import-collection') return print(await installLocalIndexedDefoldCollection(paths,
    input, setting, positionals[2], {
      key: values['plan-key'], editorVersion: values['editor-version'], editorSha1: values['editor-sha1'],
    }), values.json)
  if (command === 'unreal-inspect') {
    return print(await inspectUnreal(input, { signal: AbortSignal.timeout(120_000) }), values.json)
  }
  if (command === 'unity-bundle') return print(await runPackageOperation(paths, 'Unity Bundle', options =>
    importUnityBundle(input, { ...options, inspectOnly: values.inspect, withFbx: values.fbx })), values.json)
  if (command === 'unreal-export') return print(await runPackageOperation(paths, 'Unreal', options =>
    exportUnrealWithEditor(input, { ...options, unrealVersion: values['unreal-version'] })), values.json)
  if (command === 'unreal-extract') return print(await runPackageOperation(paths, 'Unreal', async options => {
    const source = await importSource(input)
    const settings = { ...options, inspectOnly: values.inspect, withFbx: values.fbx }
    if (!source.directory && isIoStorePath(source.path)) return processIoStore(source, settings)
    return extractUnrealPak(input, settings)
  }), values.json)
  if (command === 'package-folder') {
    const report = await runPackageFolder(input, paths, values, waitForImport)
    if (report.truncated || report.skipped || report.results?.some(result => result.error)) process.exitCode = 1
    return print(report, values.json)
  }
  if (command === 'package-inspect' || command === 'package-import') {
    if (values.queue && values['dry-run']) throw new IndexInputError('Use only one of --queue or --dry-run.')
    const source = await importSource(input)
    const report = await inspectPackage(source, { signal: AbortSignal.timeout(120_000) })
    if (command === 'package-inspect') return print(report, values.json)
    const unreal = report.format.startsWith('unreal-')
    if (unreal ? values['unity-version'] : values['unreal-version']) {
      throw new IndexInputError('Укажите версию редактора, соответствующего формату исходных данных.')
    }
    const { formats: exportFormats, ...options } = packageOptions(report.format, {
      mode: values.mode, editorVersion: values[unreal ? 'unreal-version' : 'unity-version'], formats: values.export?.split(','),
    })
    if (values['dry-run']) return print({ dryRun: true, ...report, ...options,
      ...(exportFormats && { exportFormats: exportFormats.split(',') }) }, values.json)
    const index = await AssetIndex.open(paths.database)
    try {
      const queued = index.jobs.enqueueImport(source.path, report.hash, exportFormats, options)
      if (values.queue) return print({ job: queued }, values.json)
      return print(await waitForImport(index, queued.id, paths.imports), values.json)
    } finally {
      await index.close()
    }
  }
  if (command === 'connect' && values['dry-run']) {
    return print({ dryRun: true, root: await folderPath(input) }, values.json)
  }
  if (command === 'backup' && values['dry-run']) {
    return print({ dryRun: true, database: paths.database, backups: paths.backups }, values.json)
  }
  if (command === 'doctor' && !existsSync(paths.database)) {
    return print({ node: process.version, platform: process.platform, database: paths.database, initialized: false }, values.json)
  }
  if (command === 'preview' && [values.queue, values.status, values['dry-run']].filter(Boolean).length > 1) {
    throw new IndexInputError('Use only one of --queue, --status or --dry-run.')
  }
  if (command === 'thumbnail-cache') {
    const cache = new ThumbnailCache(paths.thumbnails)
    const result = values.clear && !values['dry-run'] ? await cache.clear() : await cache.usage()
    return print(values['dry-run'] ? { dryRun: true, ...result } : result, values.json)
  }
  if (command === 'mcp') {
    const { startMcp } = await import('./asset-mcp.mjs')
    await startMcp(paths.database)
    return
  }
  const queuesPreview = command === 'preview' && !values.status
  const changesJob = command === 'jobs' && Object.keys(jobActions).filter(action => values[action]).length
  if (changesJob && (!input || changesJob > 1)) throw new IndexInputError('Specify a job ID and one action.')
  const modifiesAutomation = ['automation-set', 'automation-run', 'automation-retry', 'automation-cancel', 'automation-defold'].includes(command)
  const modifiesProject = ['project-save', 'project-collection', 'project-from-package'].includes(command) ||
    (command === 'project-members' && (values.add !== undefined || values.remove !== undefined))
  const readOnly = (!['connect', 'scan', 'watch', 'watch-packages', 'embedding-index', 'similarity-build', 'vision'].includes(command) &&
    !modifiesAutomation && !modifiesProject &&
    !modifiesProfile && !queuesPreview && !changesJob) ||
    Boolean(values['dry-run'])
  const index = readOnly ? new AssetIndex(paths.database, { readOnly }) : await AssetIndex.open(paths.database)
  try {
    const result = await execute(index, paths, command, positionals, values)
    if (command === 'doctor' && !result.ok) process.exitCode = 1
    print(result, values.json || command === 'export')
  } finally {
    await index.close()
  }
}

try {
  await main(process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = error instanceof IndexInputError ? 2 : 1
}
