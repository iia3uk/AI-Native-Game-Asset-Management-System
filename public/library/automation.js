import { automationForm } from './automation/form.js'
import { automationErrorText, automationLabels, phaseLabels } from './automation/labels.js'
import { mountAutomationPreset } from './automation/preset.js'
import { jobLines, reportLines } from './automation/report.js'
import { observeWorkspaceLanguage } from '../shared/workspace-language.js'
import { listProjects } from '../projects/data.js'

const endpoint = '/api/index/automation'

function fill(list, lines) {
  list.replaceChildren(...lines.map(line => {
    const entry = document.createElement('li')
    entry.textContent = line
    return entry
  }))
}

export function mountAutomation(panel, { json, post, library, dialog, onSaved }) {
  const $ = name => panel.querySelector('[data-' + name + ']')
  const form = $('rule')
  let language = 'ru'
  const text = () => automationLabels[language]
  const errorText = error => automationErrorText(language, error)
  let dates
  let numbers
  const date = time => dates.format(new Date(time))
  const number = count => numbers.format(count)
  const ruleForm = automationForm(form, text, number)
  let id
  let state
  let request = 0
  let jobRequest = 0
  let timer
  let busy = false
  let dirty = false
  let draftRevision = 0
  let followLatest = true
  let requestedRun
  let statusError
  let jobPage
  let inventory
  let defoldProjects
  const visible = () => dialog.open && panel.open
  const currentRun = () => state?.runs.find(run => run.id === $('runs').value)
  const preset = mountAutomationPreset($('preset'), {
    validate: input => json(endpoint + '/preset', post(input)),
    readSettings: () => ruleForm.get().settings,
    text, errorText,
    applySettings(settings) {
      const { enabled, defoldDestination, unityEditorVersion, defoldProfileProject } = ruleForm.get()
      ruleForm.set({ enabled, settings, defoldDestination, unityEditorVersion, defoldProfileProject,
        defoldProfile: state?.defoldProfile })
      markDirty()
    },
  })

  function markDirty() {
    dirty = true
    $('start').disabled = true
    ruleForm.toggle()
  }

  function setForm() {
    draftRevision = state.revision
    ruleForm.set(state)
  }

  function renderRun() {
    const run = currentRun()
    $('cancel').hidden = !run || !!run.finishedAt
    $('retry').hidden = !run || !['partial', 'failed'].includes(run.phase)
    $('cancel').disabled = $('retry').disabled = busy
    const phase = run?.defoldPending ? text().defoldExporting : phaseLabels[language][run?.phase]
    $('progress').textContent = run ? [phase, run.error].filter(Boolean).join(' · ') : ''
    const report = run?.report
    fill($('report'), report ? reportLines(report, language, number) : [])
  }

  function renderStatus() {
    $('status').textContent = statusError ? errorText(statusError) :
      state?.nextAt ? text().nextRun(date(state.nextAt)) : id ? '' : text().selectLibrary
  }

  function renderJobs() {
    const page = jobPage?.id === currentRun()?.id ? jobPage : null
    fill($('jobs'), page?.error ? [errorText(page.error)] : jobLines(page?.jobs ?? [], language))
    $('prior').hidden = !page?.offset
    $('next').hidden = page?.nextOffset == null
  }

  function paint() {
    form.hidden = !state
    preset.update(Boolean(state), busy)
    $('history').hidden = !state?.runs.length
    renderStatus()
    if (!state) return
    const select = $('runs')
    const prior = select.value
    const triggers = text().triggers
    select.replaceChildren(...state.runs.map(run =>
      new Option(date(run.startedAt) + ' · ' + triggers[run.trigger], run.id)))
    if (requestedRun && state.runs.some(run => run.id === requestedRun)) {
      select.value = requestedRun
      followLatest = requestedRun === state.runs[0]?.id
      requestedRun = null
    } else if (!followLatest && state.runs.some(run => run.id === prior)) {
      select.value = prior
    }
    $('start').disabled = busy || dirty || !state.revision || state.runs.some(run => !run.finishedAt)
    form.querySelector('button[type="submit"]').disabled = busy
    $('defold-browse').disabled = busy
    renderRun()
    renderJobs()
  }

  function translate(locale) {
    language = locale
    panel.lang = locale
    dates = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' })
    numbers = new Intl.NumberFormat(locale)
    for (const node of panel.querySelectorAll('[data-label]')) node.textContent = text()[node.dataset.label]
    for (const node of panel.querySelectorAll('[data-placeholder]')) node.placeholder = text()[node.dataset.placeholder]
    ruleForm.toggle()
    preset.translate()
    paint()
  }

  async function refresh(apply = false) {
    clearTimeout(timer)
    if (!visible() || !id) return
    const revision = ++request
    try {
      const next = await json(endpoint + '?' + new URLSearchParams({ library: id }))
      if (revision !== request || !visible()) return
      state = next
      statusError = null
      if (apply || !dirty) setForm()
      paint()
      void loadJobs(jobPage?.id === currentRun()?.id ? jobPage?.offset : 0)
      if (state.enabled || state.runs.some(run => !run.finishedAt)) timer = setTimeout(() => void refresh(), 1300)
    } catch (error) {
      if (revision === request) {
        statusError = error
        renderStatus()
      }
    }
  }

  async function loadJobs(offset = 0) {
    const run = currentRun()
    if (!run || !$('job-panel').open) return
    const revision = ++jobRequest
    try {
      const page = await json(endpoint + '/' + run.id + '/jobs?offset=' + offset)
      if (revision !== jobRequest || currentRun()?.id !== run.id) return
      jobPage = { ...page, id: run.id, offset }
      renderJobs()
    } catch (error) {
      if (revision === jobRequest && currentRun()?.id === run.id) {
        jobPage = { id: run.id, error }
        renderJobs()
      }
    }
  }

  async function write(action) {
    if (busy || !id) return
    const libraryId = id
    clearTimeout(timer)
    request++
    busy = true
    statusError = null
    paint()
    try {
      await action()
      if (libraryId !== id) return
      dirty = false
      await refresh(true)
      void loadJobs()
    } catch (error) {
      if (libraryId === id) {
        statusError = error
        renderStatus()
      }
    } finally {
      busy = false
      preset.update(Boolean(state), false)
      $('start').disabled = dirty || !state?.revision || state.runs.some(run => !run.finishedAt)
      form.querySelector('button[type="submit"]').disabled = false
      renderRun()
    }
  }

  form.addEventListener('input', markDirty)
  const chooseFolder = window.assetViewerDesktop?.chooseFolder
  if (chooseFolder) {
    $('defold-browse').hidden = false
    $('defold-browse').addEventListener('click', async () => {
      const libraryId = id
      try {
        const folder = await chooseFolder()
        if (folder && id === libraryId) {
          form.elements.defoldDestination.value = folder
          markDirty()
        }
      } catch (error) {
        if (id === libraryId) {
          statusError = error
          renderStatus()
        }
      }
    })
  }
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (!state) return
    const payload = { libraryId: id, revision: draftRevision, ...ruleForm.get() }
    void write(async () => {
      await json(endpoint, post(payload))
      if (id === payload.libraryId) preset.reset()
      await onSaved()
    })
  })
  for (const action of ['start', 'retry', 'cancel']) {
    $(action).addEventListener('click', () => {
      const target = action === 'start' ? id : currentRun()?.id
      if (!target) return
      if (action !== 'cancel') followLatest = true
      void write(() => json(endpoint + '/' + target + '/' + action, post({})))
    })
  }
  $('runs').addEventListener('change', () => {
    followLatest = currentRun() === state?.runs[0]
    renderRun()
    renderJobs()
    void loadJobs()
  })
  $('job-panel').addEventListener('toggle', () => void loadJobs())
  $('prior').addEventListener('click', () => void loadJobs(Math.max(0, jobPage.offset - 30)))
  $('next').addEventListener('click', () => void loadJobs(jobPage.nextOffset))

  function stop() {
    clearTimeout(timer)
    request++
    jobRequest++
    preset.reset()
    defoldProjects?.abort()
    defoldProjects = null
  }
  function sync() {
    if (id !== library()) {
      stop()
      id = library()
      state = null
      statusError = null
      jobPage = null
      dirty = false
      followLatest = true
      $('runs').replaceChildren()
      paint()
    }
    if (visible()) {
      void refresh()
      if (!defoldProjects) {
        const controller = new AbortController()
        defoldProjects = controller
        listProjects(json, { signal: controller.signal }).then(projects => {
          if (defoldProjects === controller) ruleForm.setDefoldProjects(projects)
        }).catch(() => {
          if (defoldProjects === controller) defoldProjects = null
        })
      }
      if (!inventory) {
        inventory = json('/api/index/engines').then(result => ruleForm.setEditors(result.unity.map(editor => editor.version)))
          .catch(() => { inventory = null })
      }
    }
  }
  panel.addEventListener('toggle', () => panel.open ? sync() : stop())
  observeWorkspaceLanguage(translate)
  return { sync, stop, focus(runId) {
    requestedRun = runId
    if (state) {
      paint()
      void loadJobs()
    }
  } }
}
