import { importerError } from './errors.js'
import { tr, importerLabel, showImporterText, observeImporterLanguage } from './language.js'
import { mountEngineStatus } from './engine-status.js'
import { mountPackageFolder } from './folder.js'
import { formatLabel, isUnityBinary, isUnityFolder, isUnrealArchive, isUnrealLoose } from './formats.js'
import { describeIssue } from './issues/index.js'
import { appendManifest, assetLabel } from './report.js'
import { appendJobReport, assetStatus } from './job-report.js'
import { mountImportOptions } from './import-options.js'
import { mountPackageExport } from './export.js'
import { requestPackageCleanup } from './cleanup.js'
import { mountCleanupHistory } from './cleanup-history.js'
import { packageArchiveControls } from './archive.js'
import { mountFolderProcessing } from './folder-processing.js'
import { dropLimit } from '../desktop-drop/selection.js'

const $ = name => document.getElementById('package-' + name)
const jobsRoute = '/api/index/jobs'
const packagesRoute = '/api/index/packages'
const batchSize = dropLimit
const selectionKey = ({ root, path }) => JSON.stringify([root, path])
const selectionLabel = ({ root, path }) => root ? path : path.replace(/[\\/]+$/, '').split(/[\\/]/).at(-1)
const active = job => ['pending', 'running'].includes(job.status)
const jobStatus = {
  pending: ['В очереди', 'Queued'], running: ['Обработка', 'Processing'], paused: ['На паузе', 'Paused'], completed: ['Обработан', 'Processed'],
  cancelled: ['Отменён', 'Cancelled'], interrupted: ['Прерван', 'Interrupted'], failed: ['Ошибка', 'Failed'],
}

function element(tag, text) {
  const node = document.createElement(tag)
  if (text) showImporterText(node, text)
  return node
}

function button(text, action) {
  const node = element('button', text)
  node.type = 'button'
  node.className = 'control'
  node.addEventListener('click', action)
  return node
}

export function mountPackageImporter({ dialog, json, post, openIndex, openLibrary, hasWatchedLibraries, openDefold }) {
  observeImporterLanguage()
  mountEngineStatus({ json })
  const importOptions = mountImportOptions($)
  const section = $('importer')
  const plans = $('plans')
  const jobs = $('jobs')
  const status = $('status')
  const cleanupStatus = $('cleanup-status')
  const pathInput = $('path')
  const fileInput = $('files')
  const dropList = $('drop-list')
  const dropReview = $('drop-review')
  const startAll = $('start-all')
  const queuedPlans = new Map()
  const bridge = window.assetViewerDesktop
  const refreshCleanupHistory = mountCleanupHistory({ $, bridge, element, button })
  let timer
  let refreshVersion = 0
  let jobRows = new Map()
  let busy = false
  let dropped = []

  const visible = () => dialog.open && section.open
  function showError(error) {
    showImporterText(status, () => importerError(error))
  }

  async function refresh() {
    clearTimeout(timer)
    const version = ++refreshVersion
    if (!visible()) return
    try {
      const { jobs: records } = await json(jobsRoute + '?type=package-import&limit=16')
      const rows = await Promise.all(records.map(async record => {
        const scan = record.result?.scanJobId
          ? (await json(jobsRoute + '/' + record.result.scanJobId)).job : null
        return { record, scan }
      }))
      if (!visible() || version !== refreshVersion) return
      const previous = jobRows
      jobRows = new Map(rows.map(row => {
        const { id } = row.record
        const key = JSON.stringify(row)
        const cached = previous.get(id)
        return [id, cached?.key === key ? cached : { key, node: jobRow(row) }]
      }))
      const nodes = [...jobRows.values()].map(row => row.node)
      if (nodes.length !== jobs.children.length || nodes.some((node, index) => jobs.children[index] !== node)) jobs.replaceChildren(...nodes)
      if (rows.some(({ record, scan }) => active(record) || (scan && active(scan)))) {
        timer = setTimeout(() => void refresh(), 1000)
      } else if (rows.some(({ record }) => record.status === 'paused') || hasWatchedLibraries()) {
        timer = setTimeout(() => void refresh(), 3000)
      }
    } catch (error) {
      if (!visible() || version !== refreshVersion) return
      showError(error)
      timer = setTimeout(() => void refresh(), 3000)
    }
  }

  function jobHeading(record, scan) {
    let label = importerLabel(jobStatus, record.status) ?? record.status
    if (active(record) && record.cancelRequested) label = tr('Отмена запрошена', 'Cancellation requested')
    else if (record.status === 'running' && record.pauseRequested) label = tr('Приостановка', 'Pausing')
    else if (record.status === 'running') label += ' · ' + record.progress + '%'
    else if (record.result?.report?.status === 'no-compatible-inputs') label = tr('Нет совместимых файлов', 'No compatible files')
    if (scan) label += ' · ' + (active(scan) ? tr('Индексация', 'Indexing') : scan.status === 'completed' ? tr('В индексе', 'Indexed') : tr('Индексация прервана', 'Indexing interrupted'))
    const trigger = record.trigger === 'watch' ? tr(' · Автоимпорт', ' · Automatic import') : ''
    return record.packageName + trigger + ' · ' + label
  }

  function jobRow({ record, scan }) {
    const row = element('li')
    row.className = 'index-analysis'
    row.append(element('p', () => jobHeading(record, scan)))
    if (record.error || scan?.error) row.append(element('p', record.error ?? scan.error))
    const controls = element('div')
    controls.className = 'index-toolbar'
    if (active(record) && !record.cancelRequested && !record.pauseRequested) {
      controls.append(jobButton(() => tr('Приостановить', 'Pause'), record, 'pause'))
    }
    if (record.status === 'paused') controls.append(jobButton(() => tr('Продолжить', 'Resume'), record, 'resume'))
    if ((active(record) || record.status === 'paused') && !record.cancelRequested) {
      controls.append(jobButton(() => tr('Отменить', 'Cancel'), record, 'cancel'))
    }
    if (['failed', 'interrupted', 'cancelled'].includes(record.status) && record.attempts < 3) {
      controls.append(jobButton(() => tr('Повторить', 'Retry'), record, 'retry'))
    }
    if (scan && !active(scan)) {
      controls.append(button(() => tr('Показать в индексе', 'Show in asset library'), () => void openLibrary(record.libraryId).catch(showError)))
    }
    if (record.result) {
      const details = element('details')
      appendJobReport(details, record.result, element)
      const exporter = (!scan || !active(scan)) && mountPackageExport({ record, json, post,
        chooseFolder: bridge?.chooseFolder, element, button })
      if (exporter) details.append(exporter.panel)
      if (openDefold && scan?.status === 'completed') {
        const prepare = button(() => tr('Подготовить коллекцию Defold', 'Prepare Defold collection'), async () => {
          if (busy) return
          busy = prepare.disabled = true
          try {
            const prepared = await json(jobsRoute + '/' + record.id + '/prepare-defold', post({}))
            dialog.close()
            await openDefold(prepared)
          } catch (error) {
            showError(error)
          } finally {
            busy = prepare.disabled = false
          }
        })
        details.append(prepare)
      }
      const archiveControls = packageArchiveControls({ bridge, record, element, button })
      if (archiveControls) details.append(archiveControls)
      if (bridge?.cleanupSource && scan?.status === 'completed' &&
          ['unreal-content', 'unreal-asset'].includes(record.result.report.packageFormat)) {
        const cleanup = button(() => tr('Исходники в корзину…', 'Move sources to Recycle Bin…'), async () => {
          if (busy) return
          busy = cleanup.disabled = true
          try { await requestPackageCleanup(bridge, record.id, cleanupStatus) }
          finally {
            busy = cleanup.disabled = false
            refreshCleanupHistory()
          }
        })
        details.append(cleanup)
      }
      appendManifest({ details, record, json, element, button, assetStatus, selectAsset: exporter?.selectAsset })
      row.append(details)
    }
    row.append(controls)
    return row
  }

  function jobButton(title, record, action) {
    return button(title, event => {
      event.currentTarget.disabled = true
      void json(jobsRoute + '/' + record.id + '/' + action, post({})).then(refresh, error => {
        showError(error)
        void refresh()
      })
    })
  }

  async function queuePlan(target, plan, options = importOptions(plan.format)) {
    if (isUnityBinary(plan.format)) options = { mode: 'engineless', formats: options.formats }
    if (isUnrealArchive(plan.format)) {
      options = { mode: 'engineless', formats: options.formats }
    }
    if (plan.format === 'unreal-asset' || (isUnrealLoose(plan.format) && options.mode === 'engineless')) {
      options = { mode: 'engineless', formats: options.formats }
    }
    const queued = await json(packagesRoute + '/import', post({ ...target, hash: plan.hash, ...options }))
    const key = selectionKey(target)
    queuedPlans.get(key)?.row.remove()
    queuedPlans.delete(key)
    startAll.hidden = queuedPlans.size < 2
    return queued
  }

  startAll.addEventListener('click', async () => {
    if (busy) return
    busy = startAll.disabled = true
    try {
      const batch = [...queuedPlans.values()].map(item => ({ ...item, options: importOptions(item.plan.format) }))
      for (const { target, plan, start, options } of batch) {
        start.disabled = true
        try { await queuePlan(target, plan, options) }
        catch (error) { showError(error); start.disabled = false }
      }
      await refresh()
    } finally {
      busy = startAll.disabled = false
    }
  })

  function planRow(target, plan) {
    const row = element('li')
    row.className = 'index-analysis'
    const details = element('details')
    const preview = element('ul')
    const shown = plan.assets.slice(0, 50)
    for (const asset of shown) {
      const status = () => isUnrealArchive(plan.format) && asset.status === 'available' ? tr('Доступно для извлечения', 'Available for extraction') :
        isUnrealLoose(plan.format) && asset.status === 'extracted' ? tr('Готово к копированию', 'Ready to copy') :
        importerLabel(assetStatus, asset.status) ?? asset.status
      preview.append(element('li', () => [assetLabel(asset), status(), asset.issue && describeIssue(asset.issue)].filter(Boolean).join(' · ')))
    }
    details.append(element('summary', () => selectionLabel(target) + ' · ' +
      tr(plan.total + ' записей', plan.total === 1 ? '1 record' : plan.total + ' records')), preview)
    if (isUnityBinary(plan.format)) {
      details.insertBefore(element('p', () => formatLabel(plan.format) + ' ' + plan.containerVersion +
        ' · Unity ' + plan.unityVersion + tr(' · Без Unity Editor', ' · Without Unity Editor')), preview)
      if (plan.resources?.length) {
        const names = plan.resources.map(resource => resource.name).join(', ')
        const resources = () => plan.format === 'unityfs'
          ? tr('Бандлы из манифеста', 'Bundles from manifest') : tr('Файлы данных', 'Data files')
        details.insertBefore(element('p', () => resources() + ' · ' + names), preview)
      }
    }
    if (plan.format === 'unreal-pak') {
      details.insertBefore(element('p', () => 'Unreal Pak ' + plan.containerVersion + tr(' · Извлечение и конвертация', ' · Extraction and conversion')), preview)
    }
    if (plan.format === 'unreal-iostore') {
      details.insertBefore(element('p', () => 'Unreal IoStore ' + plan.containerVersion + tr(' · Всего блоков · ', ' · Total chunks · ') + plan.chunks), preview)
      details.insertBefore(element('p', plan.files.map(file => file.name).join(', ')), preview)
    }
    if (isUnityFolder(plan.format)) {
      const packages = plan.packages.slice(0, 8).map(pack => pack.name + ' ' + pack.version)
      const remaining = plan.packages.length - packages.length
      details.insertBefore(element('p', () => [formatLabel(plan.format), plan.engineVersion,
        ...packages, remaining && tr('ещё ', 'more: ') + remaining].filter(Boolean).join(' · ')), preview)
    }
    if (isUnrealLoose(plan.format)) {
      details.insertBefore(element('p', () => [formatLabel(plan.format), plan.engineVersion].filter(Boolean).join(' · ')), preview)
    }
    if (plan.total > shown.length) details.append(element('p', () => tr('Показано ', 'Showing ') + shown.length + tr(' из ', ' of ') + plan.total + tr(' записей.', ' records.')))
    const start = button(() => tr('Обработать и добавить в индекс', 'Process and add to asset library'), async () => {
      if (busy) return
      busy = true
      start.disabled = true
      try {
        await queuePlan(target, plan)
        await refresh()
      } catch (error) {
        showError(error)
        start.disabled = false
      } finally {
        busy = false
      }
    })
    row.append(details, start)
    queuedPlans.set(selectionKey(target), { target, plan, row, start })
    return row
  }

  async function inspect(targets) {
    if (busy) return
    busy = true
    clearDrop()
    clearPlans()
    const unique = [...new Map(targets.filter(target => target.path).map(target => [selectionKey(target), target])).values()]
    const batch = unique.slice(0, batchSize)
    try {
      for (const [index, target] of batch.entries()) {
        showImporterText(status, () => tr(`Анализ пакета ${index + 1} из ${batch.length}…`, `Inspecting package ${index + 1} of ${batch.length}…`))
        try {
          const { package: plan } = await json(packagesRoute + '/inspect', post(target))
          plans.append(planRow(target, plan))
        } catch (error) {
          plans.append(element('li', () => selectionLabel(target) + ' · ' + importerError(error)))
        }
      }
      showImporterText(status, () => unique.length > batchSize ? tr('За один раз можно проанализировать до ', 'Inspect up to ') + batchSize + tr(' пакетов.', ' packages at a time.') : '')
      startAll.hidden = queuedPlans.size < 2
    } finally {
      busy = false
    }
  }

  function clearPlans() {
    plans.replaceChildren()
    queuedPlans.clear()
    startAll.hidden = true
  }

  function clearDrop() {
    dropped = []
    dropReview.hidden = true
    showImporterText($('drop-count'), '')
    dropList.replaceChildren()
  }

  $('form').addEventListener('submit', event => {
    event.preventDefault()
    if (dropped.length) void inspect(dropped)
    else if (pathInput.value.trim()) void inspect([{ path: pathInput.value.trim() }])
  })
  pathInput.addEventListener('input', clearDrop)
  $('drop-clear').addEventListener('click', () => {
    clearDrop()
    pathInput.value = ''
    pathInput.focus()
  })
  if (bridge?.chooseFolder) {
    const pickProject = $('pick-project')
    pickProject.hidden = false
    pickProject.addEventListener('click', async () => {
      if (busy) return
      try {
        const path = await bridge.chooseFolder()
        if (path) {
          pathInput.value = path
          await inspect([{ path }])
        }
      } catch (error) { showError(error) }
    })
  }
  const processing = mountFolderProcessing({ get: $, bridge, json, post, importOptions, refresh, openIndex, refreshCleanupHistory,
    async runLocked(action) {
      if (busy) return
      busy = true
      try { await action() }
      finally { busy = false }
    } })
  section.addEventListener('toggle', () => void refresh())
  dialog.addEventListener('close', () => {
    if (!dialog.open) void refresh()
  })
  if (bridge?.selectedFilePath) {
    const select = files => void inspect(Array.from(files, file => ({ path: bridge.selectedFilePath(file) })))
    $('pick').hidden = false
    $('pick').addEventListener('click', () => fileInput.click())
    fileInput.addEventListener('change', () => { select(fileInput.files); fileInput.value = '' })
  }
  const folder = mountPackageFolder({ $, scan: path => json(packagesRoute + '/folder', post({ path, structured: true })), inspect,
    chooseFolder: bridge?.chooseFolder, batchSize })
  return {
    refresh,
    stage(paths) {
      if (busy) return false
      clearPlans()
      dropped = [...new Set(paths)].map(path => ({ path }))
      pathInput.value = dropped.length === 1 ? dropped[0].path : ''
      dropList.replaceChildren(...dropped.map(({ path }) => element('li', path)))
      dropReview.hidden = false
      showImporterText($('drop-count'), () => tr('К анализу · ', 'Ready to inspect · ') + dropped.length)
      section.open = true
      showImporterText(status, '')
      return true
    },
    stageSearch(path) {
      if (busy || !folder.stage(path)) return false
      section.open = true
      return true
    },
    stageProcessing(path, target) {
      return !busy && processing?.stage(path, target)
    },
  }
}
