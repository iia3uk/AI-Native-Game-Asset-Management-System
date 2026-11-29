import { mountQualityProfile } from './inspector/quality-profile.js'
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
import { bindWorkspaceLanguage } from '../shared/workspace-language.js'
import { indexLabels, translateIndex } from './labels.js'
import { libraryError } from './errors.js'
import { addTerms, mountTechnicalAnalysis } from './inspector/analysis.js'

const $ = id => document.getElementById('index-' + id)

export function mountIndex({ json, post, openPreview, currentFolder, openDefold }) {
  const dialog = $('dialog')
  const details = $('metadata')
  const results = $('results')
  const status = $('status')
  const query = $('search')
  const searchMode = $('search-mode')
  const selection = $('library')
  const queryLabel = dialog.querySelector('label[for="index-search"]')
  let locale = 'ru'
  let text = indexLabels[locale]
  const errorText = error => libraryError(error, locale)
  let number = new Intl.NumberFormat(locale)
  let notice = () => ''
  let resultLabels = []
  const analysisPanel = mountTechnicalAnalysis($('analysis'))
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
  const batch = mountAssetBatch($('batch'), $('selection'), { json, post, run, errorText, locale: () => locale, refresh: refreshAfterBatch })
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
  const packageWatch = mountPackageWatch($('package-autoimport'), format => void run(async () => {
    const id = selection.value
    const enabled = !selectedLibrary()?.packageWatchFormats.includes(format)
    const { library } = await json('/api/index/libraries/' + id + '/package-watch', post({ enabled, format }))
    await refreshLibraries(id)
    await refreshJob()
    const active = library.packageWatchFormats.includes(format)
    announce(() => text[active ? 'autoImportOn' : 'autoImportOff'](packageWatch.label(format)))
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
    packageWatch.update(selectedLibrary(), busy, text.autoImport)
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
    if (clearStatus) announce(() => '')
    try {
      await action()
    } catch (error) {
      announce(() => errorText(error))
    } finally {
      busy = false
      buttons()
    }
  }

  function announce(message) {
    notice = message
    status.textContent = notice()
  }

  function paintCount() {
    const count = libraries.filter(library => !selection.value || selection.value === library.id)
      .reduce((sum, library) => sum + library.assets, 0)
    $('count').textContent = text.filesIndexed(number.format(count), count)
  }

  function paintQuery() {
    const smart = searchMode.value !== 'text'
    query.placeholder = smart ? text.smartExample : ''
    queryLabel.textContent = smart ? text.smartQuery : text.textQuery
  }

  async function refreshLibraries(preferred = selection.value) {
    ({ libraries } = await json('/api/index/libraries'))
    selection.replaceChildren(new Option(text.allLibraries, ''), ...libraries.map(library =>
      new Option(library.root, library.id)))
    if (libraries.some(library => library.id === preferred)) selection.value = preferred
    paintCount()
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
    paintAsset()
    if (!record) {
      analysisPanel.show(null)
      return
    }
    for (const field of ['category', 'license', 'note', 'review']) details.elements[field].value = record[field]
    details.elements.tags.value = record.tags.join(', ')
  }

  function paintAsset() {
    renderClassification($('classification'), asset?.classification, locale)
    if (!asset) return
    $('name').textContent = asset.name
    const info = $('file-info')
    info.replaceChildren()
    addTerms(info, [
      [text.filePath, asset.path],
      [text.size, number.format(asset.size) + ' ' + text.bytes],
      ['SHA-256', asset.hash ?? text.noHash],
      [text.availability, asset.missingSince ? text.missing : text.indexed],
    ])
  }

  async function search(from = 0, { preserveAsset = false, submitted = false } = {}) {
    const params = { q: query.value, library: selection.value, kind: $('kind').value,
      mode: semanticSelected() ? 'smart' : searchMode.value, offset: from }
    let page
    if (semanticSelected() && submitted) {
      page = await semantic.search({ q: params.q, libraryId: params.library, kind: params.kind })
      if (!page) return
    } else {
      void semantic.refresh()
      page = await json('/api/index/search?' + new URLSearchParams(params))
    }
    offset = from
    nextOffset = page.nextOffset
    if (!preserveAsset) setAsset(null)
    results.replaceChildren()
    resultLabels = []
    if (!page.assets.length) {
      const empty = document.createElement('li')
      empty.className = 'notice'
      resultLabels.push(() => { empty.textContent = libraries.length ? text.notFound : text.noLibraries })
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
      const classification = searchMode.value !== 'text' && item.classification?.label
      const location = item.library + ' / ' + item.path
      resultLabels.push(() => {
        path.textContent = [classification?.[locale], location].filter(Boolean).join(' · ')
      })
      button.append(path)
      entry.append(checkbox, button)
      results.append(entry)
    })
    for (const render of resultLabels) render()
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
      paintAsset()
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
    paintJob()
  }

  function paintJob() {
    if (!job) return
    const messages = {
      pending: text.scanQueued,
      running: text.scanRunning(number.format(job.progress)),
      cancelled: text.scanCancelled,
      interrupted: text.scanInterrupted,
      failed: job.error,
    }
    const message = job.cancelRequested && activeJob() ? text.scanCancelling :
      job.result ? text.scanReport(job.result, number.format) : messages[job.status] ?? ''
    const output = $('job-status')
    if (message !== output.textContent) output.textContent = message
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
            asset = { ...asset, classification: refreshed.classification }
            paintAsset()
            relations.refresh()
            analysisPanel.show(analysis, { keepOpen: true })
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
      paintQuery()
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
    if (!semanticSelected()) semantic.stop()
    paintQuery()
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
    announce(() => library.watching ? text.watchOn : text.watchOff)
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
    analysisPanel.show(analysis)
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
      announce(() => text.saved)
    })
  })
  $('preview').addEventListener('click', () => void run(async () => {
    const preview = await json('/api/index/assets/' + asset.id + '/open', post({}))
    dialog.close()
    await openPreview(preview)
  }))
  bindWorkspaceLanguage($('language'), language => {
    locale = language
    text = indexLabels[locale]
    number = new Intl.NumberFormat(locale)
    dialog.lang = locale
    translateIndex(dialog, text)
    selection.options[0].textContent = text.allLibraries
    paintCount()
    paintQuery()
    paintJob()
    status.textContent = notice()
    paintAsset()
    analysisPanel.translate(locale)
    quality.translate(locale)
    batch.translate(text)
    semantic.translate(locale)
    thumbnail.translate(locale)
    similar.translate(locale)
    duplicates.translate(locale)
    vision.translate(locale)
    packageWatch.update(selectedLibrary(), busy, text.autoImport)
    for (const render of resultLabels) render()
  })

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
