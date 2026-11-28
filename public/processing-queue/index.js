import { labels } from './labels.js'
import { jobRow } from './rows.js'
import { bindWorkspaceLanguage } from '../shared/workspace-language.js'

const endpoint = '/api/index/queue'
const pageSize = 25
const $ = id => document.getElementById('queue-' + id)

export function mountProcessingQueue({ json, post, openAsset }) {
  const dialog = $('dialog')
  const list = $('jobs')
  const type = $('type')
  const state = $('state')
  const language = $('language')
  const status = $('status')
  let text = labels.ru
  let jobs = []
  let jobId
  let offset = 0
  let nextOffset = null
  let timer
  let version = 0
  let working = false

  function paint() {
    const selected = document.activeElement?.closest('.queue-row')
    const action = document.activeElement?.dataset.action
    let focus
    list.replaceChildren(...jobs.map(job => {
      const row = jobRow(job, text, language.value)
      if (job.id === selected?.dataset.id && action) focus = row.querySelector('[data-action="' + action + '"]')
      return row
    }))
    focus?.focus({ preventScroll: true })
    const empty = jobs.length === 0
    status.textContent = empty ? text.empty : ''
    $('previous').disabled = offset === 0 || working
    $('next').disabled = nextOffset === null || working
    $('page').textContent = empty ? '' : (offset + 1) + '–' + (offset + jobs.length)
  }

  async function refresh({ showLoading = false, message = '' } = {}) {
    clearTimeout(timer)
    if (!dialog.open || working) return
    const request = ++version
    if (showLoading) status.textContent = text.loading
    const params = new URLSearchParams({ type: type.value, state: state.value, limit: pageSize, offset })
    if (jobId) params.set('job', jobId)
    try {
      const page = await json(endpoint + '?' + params)
      if (request !== version || !dialog.open) return
      if (!page.jobs.length && offset) {
        offset = Math.max(0, offset - pageSize)
        return refresh()
      }
      jobs = page.jobs
      nextOffset = page.nextOffset
      paint()
      if (message) status.textContent = message
      if (offset === 0) timer = setTimeout(refresh, 2500)
    } catch (error) {
      if (request === version && dialog.open) status.textContent = error.message
    }
  }

  function reset() {
    offset = 0
    void refresh({ showLoading: true })
  }

  function clearJobFocus() {
    jobId = null
    $('full').hidden = true
    reset()
  }

  function translate() {
    text = labels[language.value]
    dialog.lang = language.value
    for (const node of dialog.querySelectorAll('[data-label]')) node.textContent = text[node.dataset.label]
    paint()
  }

  function open({ type: jobType, state: jobState, job } = {}) {
    jobId = job
    if (jobType !== undefined || jobId) type.value = jobType ?? ''
    if (jobState !== undefined || jobId) state.value = jobState ?? ''
    $('full').hidden = !jobId
    if (!dialog.open) dialog.showModal()
    reset()
  }
  $('mode').addEventListener('click', () => open())
  $('close').addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => {
    if (dialog.open) return
    version++
    clearTimeout(timer)
  })
  type.addEventListener('change', clearJobFocus)
  state.addEventListener('change', clearJobFocus)
  $('full').addEventListener('click', clearJobFocus)
  bindWorkspaceLanguage(language, translate)
  $('refresh').addEventListener('click', () => void refresh())
  $('previous').addEventListener('click', () => {
    offset = Math.max(0, offset - pageSize)
    void refresh()
  })
  $('next').addEventListener('click', () => {
    if (nextOffset === null) return
    offset = nextOffset
    void refresh()
  })
  list.addEventListener('click', async event => {
    const button = event.target.closest('[data-action]')
    if (!button || working) return
    const job = jobs.find(item => item.id === button.closest('.queue-row')?.dataset.id)
    if (!job) return
    const action = button.dataset.action
    if (action === 'open') {
      dialog.close()
      await openAsset(job.assetId)
      return
    }
    if (action === 'cancel' && !window.confirm(text.confirm(job.assetName ?? job.packageName ?? job.libraryName ?? text[job.type]))) return
    working = true
    version++
    button.disabled = true
    let message
    try {
      await json('/api/index/jobs/' + job.id + '/' + action, post({}))
    } catch (error) {
      message = error.message
    } finally {
      working = false
      button.disabled = false
    }
    await refresh({ message })
  })
  return { open }
}
