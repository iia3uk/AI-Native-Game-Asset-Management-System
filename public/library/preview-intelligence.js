import { mountSavedVisualReport, supportsVisualReport } from '../shared/saved-visual-report.js'
import { indexLabels } from './labels.js'
import { mediaLabels } from './media-labels.js'

export function mountPreviewIntelligence(panel, { json, post, onQueued }) {
  const language = panel.querySelector('select')
  const action = panel.querySelector('button')
  const status = panel.querySelector('[role=status]')
  const renderReport = mountSavedVisualReport(panel.querySelector('#index-vision-report'))
  let asset
  let data
  let timer
  let generation = 0
  let running = false
  let operation
  let failure
  let locale = 'ru'
  let label = indexLabels[locale]
  let messages = mediaLabels[locale].vision
  const path = () => '/api/index/assets/' + asset.id
  const polling = () => ['pending', 'running'].includes(data?.preview)

  function render() {
    const result = data?.report
    renderReport(result, { language: data?.language ?? language.value, locale })
    action.hidden = data?.status !== 'ready' || data.provider.state !== 'ready' || polling()
    action.disabled = running
    language.disabled = running
    action.textContent = data?.preview !== 'available' ? label.visionPrepare :
      result ? label.visionAgain : label.visionAnalyze
    status.textContent = (running && label[operation]) || failure || ((data?.status !== 'ready' ? messages[data?.status] :
      messages[data.provider.state] ?? messages[data.preview]) ?? '')
  }

  async function refresh() {
    clearTimeout(timer)
    if (!asset || panel.hidden || !panel.open || running) return
    const revision = ++generation
    try {
      const state = await json(path() + '/vision?language=' + language.value)
      if (revision !== generation) return
      data = state
      failure = undefined
      render()
      if (polling()) timer = setTimeout(refresh, 1_000)
    } catch (error) {
      if (revision !== generation) return
      data = undefined
      failure = error.message
      render()
    }
  }

  action.addEventListener('click', async () => {
    if (!asset || running || action.hidden) return
    const prepare = data.preview !== 'available'
    if (!prepare && data.provider.remote && !window.confirm(label.visionConsent(data.provider.host, data.provider.model))) return
    const revision = ++generation
    running = true
    failure = undefined
    operation = prepare ? 'visionPreparing' : 'visionAnalyzing'
    render()
    try {
      if (prepare) {
        await json(path() + '/thumbnail?verified=1', post({}))
        if (revision === generation) void onQueued()
      } else {
        const result = await json(path() + '/vision', post({ language: language.value, refresh: Boolean(data.report),
          allowRemote: data.provider.remote, confirmation: data.confirmation }))
        if (revision === generation) data = { ...data, report: result.report }
      }
      running = false
      if (revision === generation) render()
      await refresh()
    } catch (error) {
      running = false
      if (revision === generation) {
        failure = error.message
        render()
      } else {
        await refresh()
      }
    }
  })
  language.addEventListener('change', () => { data = failure = undefined; render(); void refresh() })
  panel.addEventListener('toggle', () => {
    if (panel.open) void refresh()
    else { clearTimeout(timer); generation++ }
  })
  return {
    select(record) {
      if (asset?.id === record?.id && asset?.hash === record?.hash) return
      generation++
      asset = record
      data = failure = undefined
      panel.hidden = !record || record.missingSince || !supportsVisualReport(record.ext)
      if (panel.hidden) panel.open = false
      render()
      void refresh()
    },
    refresh,
    translate(language) {
      locale = language
      label = indexLabels[locale]
      messages = mediaLabels[locale].vision
      render()
    },
  }
}
