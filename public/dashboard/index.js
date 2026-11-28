import { phaseLabels } from '../library/automation/labels.js'
import { labels as queueLabels } from '../processing-queue/labels.js'
import { jobStatus, jobTitle } from '../processing-queue/rows.js'
import { byteSize } from '../shared/byte-size.js'
import { bindWorkspaceLanguage } from '../shared/workspace-language.js'
import { dashboardLabels } from './labels.js'
import { overviewRow } from './rows.js'

const $ = name => document.getElementById('overview-' + name)

export function mountDashboard({ json, openIndex, openQueue, openProjects, openAssistant, openDemo }) {
  const dialog = $('dialog')
  const language = $('language')
  const status = $('status')
  const content = $('content')
  let snapshot
  let fingerprint
  let pending
  let timer

  const actions = {
    library: button => openIndex({ libraryId: button.dataset.id ?? '' }),
    connect: () => openIndex({ section: 'connect' }),
    importer: () => openIndex({ section: 'importer' }),
    search: () => openIndex({ section: 'search' }),
    duplicates: () => openIndex({ section: 'duplicates' }),
    projects: () => openProjects(),
    assistant: openAssistant,
    demo: openDemo,
    queue: () => openQueue({ type: '', state: '' }),
    active: () => openQueue({ type: '', state: 'active' }),
    paused: () => openQueue({ type: '', state: 'paused' }),
    failed: () => openQueue({ type: '', state: 'failed' }),
    job: button => openQueue({ job: button.dataset.id }),
    run: button => openIndex({ section: 'automation', libraryId: button.dataset.library, runId: button.dataset.id }),
  }

  function render() {
    const locale = language.value
    const text = dashboardLabels[locale]
    const processing = queueLabels[locale]
    dialog.lang = locale
    for (const node of dialog.querySelectorAll('[data-label]')) node.textContent = text[node.dataset.label]
    content.hidden = !snapshot
    if (!snapshot) return
    const number = new Intl.NumberFormat(locale)
    const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' })
    const date = time => dates.format(new Date(time))
    const { counts, libraries, jobs, automation } = snapshot
    $('asset-count').textContent = number.format(counts.assets)
    $('asset-types').textContent = [text.models + ' ' + number.format(counts.models),
      text.textures + ' ' + number.format(counts.images), byteSize(counts.bytes, locale)].join(' · ')
    for (const state of ['active', 'paused', 'failed']) $('job-' + state).textContent = number.format(jobs[state])
    $('library-count').textContent = number.format(counts.libraries)
    $('automation-summary').textContent = [
      text.rules + ' ' + number.format(automation.enabled),
      text.running + ' ' + number.format(automation.active),
      automation.nextAt !== null && text.next + ' · ' + date(automation.nextAt),
    ].filter(Boolean).join(' · ')
    const focused = document.activeElement?.dataset
    const populate = (list, empty, rows) => {
      list.replaceChildren(...rows)
      empty.hidden = rows.length > 0
      if (focused?.id) {
        const match = [...list.querySelectorAll('button')].find(button =>
          button.dataset.go === focused.go && button.dataset.id === focused.id)
        match?.focus({ preventScroll: true })
      }
    }
    populate($('libraries'), $('empty-libraries'), libraries.map(library => overviewRow({
      title: library.name, id: library.id, action: 'library', badge: number.format(library.assets),
      details: [library.indexedAt ? text.scanned + ' · ' + date(library.indexedAt) : text.waiting,
        library.watching && text.watching].filter(Boolean).join(' · '),
    })))
    populate($('jobs'), $('empty-jobs'), jobs.recent.map(job => overviewRow({
      title: jobTitle(job, processing), id: job.id, action: 'job', status: job.status,
      details: [processing[job.type], date(job.createdAt), job.error].filter(Boolean).join(' · '),
      badge: processing[jobStatus(job)],
    })))
    populate($('runs'), $('empty-runs'), automation.recent.map(run => overviewRow({
      title: run.libraryName, details: date(run.startedAt), badge: phaseLabels[locale][run.phase],
      action: 'run', id: run.id, libraryId: run.libraryId, status: run.phase,
    })))
  }

  async function refresh() {
    if (!dialog.open || pending) return
    clearTimeout(timer)
    const request = new AbortController()
    pending = request
    $('refresh').disabled = true
    if (!snapshot) status.textContent = dashboardLabels[language.value].loading
    try {
      const next = await json('/api/index/overview', { signal: request.signal })
      if (!dialog.open || request.signal.aborted) return
      const serialized = JSON.stringify(next)
      if (serialized !== fingerprint) {
        snapshot = next
        fingerprint = serialized
        render()
      }
      status.textContent = ''
    } catch (error) {
      if (!request.signal.aborted && dialog.open) status.textContent = error.message
    } finally {
      if (pending === request) {
        pending = null
        $('refresh').disabled = false
        if (dialog.open) timer = setTimeout(refresh, snapshot?.jobs.active || snapshot?.automation.active ? 2000 : 5000)
      }
    }
  }

  $('mode').addEventListener('click', () => {
    dialog.showModal()
    void refresh()
  })
  $('refresh').addEventListener('click', () => void refresh())
  $('close').addEventListener('click', () => dialog.close())
  bindWorkspaceLanguage(language, render)
  dialog.addEventListener('close', () => {
    if (dialog.open) return
    pending?.abort()
    pending = null
    clearTimeout(timer)
  })
  dialog.addEventListener('click', event => {
    const button = event.target.closest('[data-go]')
    const action = button && actions[button.dataset.go]
    if (!action) return
    dialog.close()
    void action(button)
  })
}
