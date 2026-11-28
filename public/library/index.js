import { mountQualityProfile } from './quality-profile.js'
import { mountIndexThumbnail } from './index-thumbnail.js'
import { mountPackageImporter } from '../package-importer/index.js'
import { mountPackageWatch } from './package-watch.js'
import { renderClassification } from './classification.js'
import { mountAssetRelations } from './relations/index.js'
import { mountSemanticSearch } from './semantic-search.js'
import { mountAssetSimilarity } from './asset-similarity.js'
import { mountPreviewIntelligence } from './preview-intelligence.js'
import { mountDuplicateGroups } from './duplicate-groups.js'
import { mountAutomation } from './automation.js'
import { mountAssetBatch } from './batch/index.js'

const $ = id => document.getElementById('index-' + id)
const number = new Intl.NumberFormat('ru')
const decimal = new Intl.NumberFormat('ru', { maximumFractionDigits: 4 })

const analysisStatus = {
  analyzed: 'Анализ выполнен.',
  partial: 'Часть данных недоступна.',
  invalid: 'Ошибка в структуре файла или неподдерживаемая версия формата.',
  limited: 'Часть файла недоступна для анализа.',
  pending: 'Данные появятся после следующего сканирования.',
  unsupported: 'Технический анализ для этого формата пока недоступен.',
}
const analysisIssue = {
  'incomplete-geometry': 'Не удалось определить часть геометрии.',
  'invalid-material-reference': 'В модели есть ссылка на отсутствующий материал.',
  'invalid-material-library': 'У файла материалов повреждена структура.',
  'invalid-skin-reference': 'В скелете есть ссылка на отсутствующий узел.',
  'invalid-geometry-reference': 'В модели есть некорректные координаты или индексы вершин.',
  'invalid-uv-reference': 'В модели есть некорректные ссылки на UV-координаты.',
  'unsupported-obj-surfaces': 'Файл содержит кривые или поверхности, для которых число граней неизвестно.',
  'unreadable-texture-reference': 'Не удалось разобрать часть ссылок на текстуры.',
  'analysis-size-limit': 'Файл превысил ограничение размера для технического анализа.',
  'image-dimensions-unknown': 'В доступной части заголовка размер изображения не найден.',
}
const dependencyStatus = {
  available: 'в индексе', unavailable: 'отсутствует в индексе', unindexed: 'формат вне индекса',
  embedded: 'встроен', outside: 'вне библиотеки', external: 'внешний адрес', unresolved: 'не удалось разрешить',
}
const dependencyRole = { image: 'Изображение', buffer: 'Буфер', 'material-library': 'Библиотека материалов' }

function addTerms(list, terms) {
  for (const [label, value] of terms) {
    const term = document.createElement('dt')
    const description = document.createElement('dd')
    term.textContent = label
    description.textContent = value
    list.append(term, description)
  }
}

function renderAnalysis(analysis, { keepOpen = false } = {}) {
  const panel = $('analysis')
  const metrics = $('metrics')
  const dependencies = $('dependencies')
  metrics.replaceChildren()
  dependencies.replaceChildren()
  if (!keepOpen) panel.open = false
  if (!analysis) return
  const { status, issues, metrics: values, dependenciesTruncated } = analysis
  $('analysis-status').textContent = [analysisStatus[status], ...issues.map(issue => analysisIssue[issue]).filter(Boolean),
    dependenciesTruncated ? 'Показана часть зависимостей.' : ''].filter(Boolean).join(' ')
  const labels = {
    vertices: 'Вершины', triangles: 'Треугольники', meshes: 'Меши', materials: 'Материалы', textures: 'Текстуры',
    hasUV: 'UV', skins: 'Скелеты', bones: 'Кости', animations: 'Клипы', lod: 'Признаки LOD',
    collisionNamed: 'Признаки коллизий по именам',
  }
  const valueText = value => value === null ? 'Неизвестно' : typeof value === 'boolean' ?
    value ? 'Обнаружены' : 'Не обнаружены' : number.format(value)
  addTerms(metrics, Object.entries(labels).filter(([key]) => key in values)
    .map(([key, label]) => [label, valueText(values[key])]))
  if (values.width && values.height) addTerms(metrics, [['Размер изображения', values.width + ' × ' + values.height + ' px']])
  if ('bounds' in values) {
    const axis = value => value.map(component => decimal.format(component)).join(' × ')
    const box = values.bounds
    const label = box?.kind === 'scene-aabb' ? 'Охватывающие габариты сцены' : 'Габариты'
    addTerms(metrics, [[label, box ? axis(box.size) : 'Неизвестно']])
    if (box) addTerms(metrics, [['Границы XYZ', '[' + axis(box.min) + '] … [' + axis(box.max) + ']']])
  }
  for (const { role, status, path, via, dimensions } of analysis.dependencies) {
    const item = document.createElement('li')
    const source = path ? ' — ' + path : ''
    const viaText = via ? ' через ' + via : ''
    const size = dimensions ? ' · ' + dimensions.width + ' × ' + dimensions.height + ' px' : ''
    item.textContent = dependencyRole[role] + source + viaText + ' · ' + dependencyStatus[status] + size
    dependencies.append(item)
  }
}

export function mountIndex({ json, post, openPreview, currentFolder, openDefold }) {
  const dialog = $('dialog')
  const details = $('metadata')
  const results = $('results')
  const status = $('status')
  const query = $('search')
  const searchMode = $('search-mode')
  const selection = $('library')
  const semanticSelected = () => searchMode.value === 'semantic'
  const semantic = mountSemanticSearch({ panel: $('semantic'), button: $('semantic-build'), status: $('semantic-status'),
    json, post, library: () => selection.value, selected: semanticSelected })
  let libraries = []
  let asset
  let offset = 0
  let nextOffset = null
  let busy = false
  let job
  let pollTimer
  const batch = mountAssetBatch($('batch'), $('selection'), { json, post, run, refresh: refreshAfterBatch })
  const quality = mountQualityProfile({ json, post, run, currentAsset: () => asset?.id })
  const similar = mountAssetSimilarity($('similar'), { json, openAsset: selectIndexed, library: () => selection.value })
  const vision = mountPreviewIntelligence($('vision'), { json, post, onQueued: () => thumbnail.refresh() })
  const duplicates = mountDuplicateGroups($('duplicates'), { json, post, dialog, openAsset: selectIndexed,
    library: () => selection.value })
  const automation = mountAutomation($('automation'), { json, post, dialog, library: () => selection.value,
    onSaved: () => run(async () => { await refreshLibraries(); await refreshJob() }) })
  const thumbnail = mountIndexThumbnail({ json, post, onStatusChange: status => {
    if (status === 'available') void similar.refresh()
    void vision.refresh()
  } })
  const relations = mountAssetRelations($('relations'), { json, openAsset: selectIndexed })
  const packages = mountPackageImporter({ dialog, json, post, openIndex, openDefold,
    hasWatchedLibraries: () => libraries.some(library => library.packageWatchFormats.length),
    openLibrary: id => run(async () => {
      await refreshLibraries(id)
      query.value = $('kind').value = ''
      await search()
      await refreshJob()
    }),
  })

  const activeJob = () => ['pending', 'running'].includes(job?.status)
  const selectedLibrary = () => libraries.find(library => library.id === selection.value)
  const watching = () => Boolean(selectedLibrary()?.watching)
  const observing = () => watching() || Boolean(selectedLibrary()?.packageWatchFormats.length) || selectedLibrary()?.automationWatching
  const packageWatch = mountPackageWatch($('package-autoimport'), (format, label) => void run(async () => {
    const id = selection.value
    const enabled = !selectedLibrary()?.packageWatchFormats.includes(format)
    const { library } = await json('/api/index/libraries/' + id + '/package-watch', post({ enabled, format }))
    await refreshLibraries(id)
    await refreshJob()
    const active = library.packageWatchFormats.includes(format)
    status.textContent = 'Автоимпорт ' + label + (active ? ' включён. Задания появятся в разделе импорта.' : ' выключен.')
    if (active) document.getElementById('package-importer').open = true
    void packages.refresh()
  }))

  function buttons() {
    batch.busy(busy)
    quality.busy(busy)
    semantic.busy(busy)
    $('connect').querySelector('button:not([type])').disabled = busy
    $('pick').disabled = busy
    $('query').querySelector('button').disabled = busy
    selection.disabled = $('kind').disabled = searchMode.disabled = busy
    for (const id of ['rescan', 'watch', 'disconnect']) $(id).disabled = busy || !selection.value
    $('watch').setAttribute('aria-pressed', String(watching()))
    packageWatch.update(selectedLibrary(), busy)
    $('rescan').disabled ||= activeJob()
    $('cancel-scan').disabled = busy || Boolean(job?.cancelRequested)
    $('retry-scan').disabled = busy
    $('prev').disabled = busy || offset === 0
    $('next').disabled = busy || nextOffset === null
    $('preview').disabled = busy || !asset || Boolean(asset.missingSince)
    details.querySelector('button[type="submit"], button:not([type])').disabled = busy
    results.setAttribute('aria-busy', String(busy))
  }

  async function run(action, { clearStatus = true } = {}) {
    if (busy) return
    busy = true
    buttons()
    if (clearStatus) status.textContent = ''
    try {
      await action()
    } catch (error) {
      status.textContent = error.message
    } finally {
      busy = false
      buttons()
    }
  }

  async function refreshLibraries(preferred = selection.value) {
    ({ libraries } = await json('/api/index/libraries'))
    selection.replaceChildren(new Option('Все библиотеки', ''), ...libraries.map(library =>
      new Option(library.root, library.id)))
    if (libraries.some(library => library.id === preferred)) selection.value = preferred
    const count = libraries.filter(library => !selection.value || selection.value === library.id)
      .reduce((sum, library) => sum + library.assets, 0)
    $('count').textContent = number.format(count) + ' файлов в индексе'
    duplicates.sync()
    automation.sync()
  }

  function setAsset(record) {
    asset = record
    details.hidden = !record
    quality.visible(Boolean(record))
    thumbnail.select(record)
    similar.select(record)
    vision.select(record)
    relations.select(record)
    renderClassification($('classification'), record?.classification)
    if (!record) return
    $('name').textContent = record.name
    const info = $('file-info')
    info.replaceChildren()
    addTerms(info, [
      ['Путь', record.path],
      ['Размер', number.format(record.size) + ' Б'],
      ['SHA-256', record.hash ?? 'Не рассчитан'],
      ['Доступность', record.missingSince ? 'Исходный файл отсутствует' : 'В индексе'],
    ])
    for (const field of ['category', 'license', 'note', 'review']) details.elements[field].value = record[field]
    details.elements.tags.value = record.tags.join(', ')
  }

  async function search(from = 0, { preserveAsset = false, submitted = false } = {}) {
    const params = { q: query.value, library: selection.value, kind: $('kind').value,
      mode: semanticSelected() ? 'smart' : searchMode.value, offset: from }
    let page
    if (semanticSelected() && submitted) {
      page = await semantic.search({ q: params.q, libraryId: params.library, kind: params.kind })
      if (!page) return
    } else {
      void semantic.refresh('Нажмите «Найти», чтобы запустить поиск с embeddings.')
      page = await json('/api/index/search?' + new URLSearchParams(params))
    }
    offset = from
    nextOffset = page.nextOffset
    if (!preserveAsset) setAsset(null)
    results.replaceChildren()
    if (!page.assets.length) {
      const empty = document.createElement('li')
      empty.className = 'notice'
      empty.textContent = libraries.length ? 'Файлы по этому запросу не найдены.' : 'Подключите папку с ассетами.'
      results.append(empty)
    }
    batch.render(page.assets, (item, checkbox) => {
      const entry = document.createElement('li')
      const button = document.createElement('button')
      const path = document.createElement('small')
      button.type = 'button'
      button.className = 'control'
      button.dataset.id = item.id
      button.textContent = item.name
      const type = searchMode.value !== 'text' && item.classification?.label.ru
      path.textContent = [type, item.library + ' / ' + item.path].filter(Boolean).join(' · ')
      button.append(path)
      entry.append(checkbox, button)
      results.append(entry)
    })
  }

  async function refreshAfterBatch(ids) {
    if (!dialog.open) return
    if (asset && ids.includes(asset.id)) {
      const { asset: updated } = await json(quality.assetUrl(asset.id))
      if (!dialog.open) return
      const drafts = ['category', 'tags', 'note', 'review', 'license'].flatMap(field => {
        const initial = field === 'tags' ? asset.tags.join(', ') : asset[field]
        const value = details.elements[field].value
        return value === initial ? [] : [[field, value]]
      })
      asset = updated
      for (const field of ['category', 'review']) details.elements[field].value = updated[field]
      details.elements.tags.value = updated.tags.join(', ')
      for (const [field, value] of drafts) details.elements[field].value = value
    }
    if (!semanticSelected()) await search(0, { preserveAsset: true })
  }

  async function scan(id) {
    const { job: queued } = await json('/api/index/libraries/' + id + '/jobs', post({}))
    showJob(queued)
  }

  function showJob(record) {
    clearTimeout(pollTimer)
    job = record
    const output = $('job-status')
    output.hidden = !job
    $('cancel-scan').hidden = !activeJob()
    $('retry-scan').hidden = !['failed', 'interrupted', 'cancelled'].includes(job?.status) || job.attempts >= 3
    buttons()
    const poll = activeJob() ? 500 : observing() ? 2000 : 0
    if (poll && dialog.open) pollTimer = setTimeout(() => void pollJob(), poll)
    if (!job) return
    const messages = {
      pending: 'Сканирование в очереди.',
      running: 'Проверено файлов: ' + number.format(job.progress),
      cancelled: 'Сканирование отменено.',
      interrupted: 'Сканирование прервано. Задание можно запустить повторно.',
      failed: job.error,
    }
    const report = job.result
    const text = job.cancelRequested && activeJob() ? 'Отменяю сканирование…' :
      report ? 'Добавлено: ' + report.added + ' · Изменено: ' + report.changed +
        ' · Перемещено: ' + report.moved + ' · Отсутствует: ' + report.missing : messages[job.status]
    if (text !== output.textContent) output.textContent = text
  }

  async function pollJob() {
    if (!dialog.open || !selection.value) return
    if (busy) {
      pollTimer = setTimeout(() => void pollJob(), 500)
      return
    }
    await run(async () => {
      try {
        const previous = job
        if (activeJob()) {
          const { job: current } = await json('/api/index/jobs/' + previous.id)
          showJob(current)
        } else await refreshJob()
        if (job?.status === 'completed' && (job.id !== previous?.id || previous?.status !== 'completed')) {
          await refreshLibraries(job.libraryId)
          // Automatic scans must not dismiss metadata fields while the user is editing them.
          const automatic = job.trigger === 'watch' || job.automation
          await search(automatic ? offset : 0, { preserveAsset: automatic })
          if (automatic && asset) {
            const { asset: refreshed, analysis, validation } = await json(quality.assetUrl(asset.id))
            renderClassification($('classification'), refreshed.classification)
            relations.refresh()
            renderAnalysis(analysis, { keepOpen: true })
            quality.show(validation)
            void thumbnail.refresh()
          }
        }
      } catch (error) {
        clearTimeout(pollTimer)
        if ((activeJob() || observing()) && dialog.open) pollTimer = setTimeout(() => void pollJob(), 1500)
        throw error
      }
    }, { clearStatus: false })
  }

  async function refreshJob() {
    if (!selection.value) return showJob(null)
    const params = new URLSearchParams({ library: selection.value, limit: 1, type: 'scan' })
    const { jobs } = await json('/api/index/jobs?' + params)
    showJob(jobs[0])
  }

  function openIndex({ section, libraryId, runId } = {}) {
    if (dialog.open) return
    const root = currentFolder()
    if (root && !$('root').value) $('root').value = root
    dialog.showModal()
    void packages.refresh()
    return run(async () => {
      await refreshLibraries(libraryId ?? selection.value)
      if (libraryId !== undefined || section === 'search') query.value = $('kind').value = ''
      if (section === 'search') searchMode.value = 'smart'
      await search()
      await refreshJob()
      if (!dialog.open) return
      if (section === 'connect') $('root').focus()
      if (section === 'search') query.focus()
      const panels = { importer: 'package-importer', duplicates: 'index-duplicates', automation: 'index-automation' }
      if (panels[section]) {
        const panel = document.getElementById(panels[section])
        panel.open = true
        if (section === 'automation') automation.focus(runId)
        panel.querySelector('summary').focus()
        panel.scrollIntoView({ block: 'start' })
      }
    })
  }
  $('mode').addEventListener('click', openIndex)
  $('close').addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => {
    if (dialog.open) return
    clearTimeout(pollTimer)
    semantic.stop()
    duplicates.stop()
    automation.stop()
    thumbnail.select(null)
    vision.select(null)
    relations.select(null)
    batch.reset()
  })
  if (window.assetViewerDesktop) {
    $('pick').hidden = false
    $('pick').addEventListener('click', () => void run(async () => {
      const path = await window.assetViewerDesktop.chooseFolder()
      if (path) $('root').value = path
    }))
  }
  $('connect').addEventListener('submit', event => {
    event.preventDefault()
    void run(async () => {
      const { library } = await json('/api/index/libraries', post({ path: $('root').value }))
      $('root').value = ''
      await refreshLibraries(library.id)
      await scan(library.id)
    })
  })
  $('query').addEventListener('submit', event => { event.preventDefault(); void run(() => search(0, { submitted: true })) })
  searchMode.addEventListener('change', () => {
    const smart = searchMode.value !== 'text'
    if (!semanticSelected()) semantic.stop()
    query.placeholder = smart ? 'Например, сосны до 5000 треугольников' : ''
    document.querySelector('label[for="index-search"]').textContent = smart
      ? 'Опиши нужный ассет' : 'Имя, путь, формат или метаданные'
    void run(() => search())
  })
  selection.addEventListener('change', () => {
    semantic.stop()
    void run(async () => { await refreshLibraries(); await search(); await refreshJob() })
  })
  $('kind').addEventListener('change', () => void run(() => search()))
  $('rescan').addEventListener('click', () => void run(() => scan(selection.value)))
  $('watch').addEventListener('click', () => void run(async () => {
    const id = selection.value
    const { library } = await json('/api/index/libraries/' + id + '/watch', post({ enabled: !watching() }))
    await refreshLibraries(id)
    await refreshJob()
    if (library.watching && job?.status === 'completed') {
      await refreshLibraries(id)
      await search(offset, { preserveAsset: true })
    }
    status.textContent = library.watching ? 'Наблюдение за папкой включено.' : 'Наблюдение за папкой выключено.'
  }))
  $('cancel-scan').addEventListener('click', () => void run(async () => {
    const { job: current } = await json('/api/index/jobs/' + job.id + '/cancel', post({}))
    showJob(current)
  }))
  $('retry-scan').addEventListener('click', () => void run(async () => {
    const { job: current } = await json('/api/index/jobs/' + job.id + '/retry', post({}))
    showJob(current)
  }))
  $('disconnect').addEventListener('click', () => void run(async () => {
    semantic.stop()
    const id = selection.value
    await json('/api/index/libraries/' + id + '/disconnect', post({}))
    batch.disconnect(id)
    await refreshLibraries('')
    await search()
    showJob(null)
  }))
  $('prev').addEventListener('click', () => void run(() => search(Math.max(0, offset - 50))))
  $('next').addEventListener('click', () => void run(() => search(nextOffset)))
  async function readAsset(id) {
    const { asset: record, analysis, validation } = await json(quality.assetUrl(id))
    setAsset(record)
    renderAnalysis(analysis)
    quality.show(validation)
    await quality.load()
    details.scrollIntoView({ block: 'nearest' })
  }
  function selectIndexed(id) { return run(() => readAsset(id)) }
  results.addEventListener('click', event => {
    const id = event.target.closest('button')?.dataset.id
    if (id) selectIndexed(id)
  })
  details.addEventListener('submit', event => {
    event.preventDefault()
    if (!asset) return
    void run(async () => {
      const { category, tags, review, license, note } = Object.fromEntries(new FormData(details))
      const { asset: record } = await json('/api/index/assets/' + asset.id,
        post({ category, tags: tags.split(',').map(tag => tag.trim()).filter(Boolean), review, license, note }))
      setAsset(record)
      status.textContent = 'Метаданные сохранены в индексе.'
    })
  })
  $('preview').addEventListener('click', () => void run(async () => {
    const preview = await json('/api/index/assets/' + asset.id + '/open', post({}))
    dialog.close()
    await openPreview(preview)
  }))
  return {
    open: openIndex,
    stageLibrary(path) {
      if (busy) return false
      if (!dialog.open) void openIndex({ section: 'connect' })
      $('root').value = path
      $('root').focus()
      return true
    },
    stagePackages(paths) {
      if (!packages.stage(paths)) return false
      if (!dialog.open) void openIndex({ section: 'importer' })
      return true
    },
    stagePackageSearch(path) {
      if (!packages.stageSearch(path)) return false
      if (!dialog.open) void openIndex({ section: 'importer' })
      return true
    },
    stageFolderProcessing: packages.stageProcessing,
    async inspect(id) {
      await openIndex()
      await selectIndexed(id)
    },
  }
}
