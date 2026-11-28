import { automationForm } from './automation/form.js'
import { phaseLabels } from './automation/labels.js'
import { mountAutomationPreset } from './automation/preset.js'

const endpoint = '/api/index/automation'
const triggers = { initial: 'Первый запуск', change: 'Изменение файлов', interval: 'По расписанию', manual: 'Вручную' }
const jobTypes = { scan: 'Индексация', 'package-import': 'Импорт', thumbnail: 'Миниатюра' }
const jobStatuses = {
  pending: 'В очереди', running: 'Выполняется', completed: 'Готово',
  failed: 'Ошибка', interrupted: 'Прервано', cancelled: 'Отменено',
}
const date = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' })
const fmt = new Intl.NumberFormat('ru')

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
  const ruleForm = automationForm(form)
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
  const visible = () => dialog.open && panel.open
  const currentRun = () => state?.runs.find(run => run.id === $('runs').value)
  const preset = mountAutomationPreset($('preset'), {
    validate: input => json(endpoint + '/preset', post(input)),
    readSettings: () => ruleForm.get().settings,
    applySettings(settings) {
      ruleForm.set({ enabled: form.elements.enabled.checked, settings })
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
    $('progress').textContent = run ? [phaseLabels.ru[run.phase], run.error].filter(Boolean).join(' · ') : ''
    const report = run?.report
    fill($('report'), report ? [
      'Файлов в исходной библиотеке: ' + fmt.format(report.scan.assets),
      ...(report.scan.packageSourcesChanged ? ['Изменившиеся составные пакеты: ' + fmt.format(report.scan.packageSourcesChanged)] : []),
      'Проверено библиотек: ' + fmt.format(report.libraries - report.skipped),
      'Подготовлено для поиска похожих: ' + fmt.format(report.previews.indexed) + ' из ' + fmt.format(report.previews.eligible),
      ...report.jobs.map(job => jobTypes[job.type] + ' · ' + jobStatuses[job.status] + ' · ' + fmt.format(job.count)),
      ...(report.duplicates ? [
        'Группы дубликатов · побайтовые ' + fmt.format(report.duplicates.bytes) +
          ' · геометрия ' + fmt.format(report.duplicates.geometry) + ' · миниатюры ' + fmt.format(report.duplicates.visual),
      ] : []),
    ] : [])
  }

  function paint() {
    form.hidden = !state
    preset.update(Boolean(state), busy)
    $('history').hidden = !state?.runs.length
    if (!state) return
    const select = $('runs')
    const prior = select.value
    select.replaceChildren(...state.runs.map(run =>
      new Option(date.format(new Date(run.startedAt)) + ' · ' + triggers[run.trigger], run.id)))
    if (requestedRun && state.runs.some(run => run.id === requestedRun)) {
      select.value = requestedRun
      followLatest = requestedRun === state.runs[0]?.id
      requestedRun = null
    } else if (!followLatest && state.runs.some(run => run.id === prior)) {
      select.value = prior
    }
    $('start').disabled = busy || dirty || !state.revision || state.runs.some(run => !run.finishedAt)
    form.querySelector('button[type="submit"]').disabled = busy
    $('status').textContent = state.nextAt ? 'Следующий запуск · ' + date.format(new Date(state.nextAt)) : ''
    renderRun()
  }

  async function refresh(apply = false) {
    clearTimeout(timer)
    if (!visible() || !id) return
    const revision = ++request
    try {
      const next = await json(endpoint + '?' + new URLSearchParams({ library: id }))
      if (revision !== request || !visible()) return
      state = next
      if (apply || !dirty) setForm()
      paint()
      void loadJobs(Number($('jobs').dataset.offset ?? 0))
      if (state.enabled || state.runs.some(run => !run.finishedAt)) timer = setTimeout(() => void refresh(), 1300)
    } catch (error) {
      if (revision === request) $('status').textContent = error.message
    }
  }

  async function loadJobs(offset = 0) {
    const run = currentRun()
    if (!run || !$('job-panel').open) return
    const revision = ++jobRequest
    try {
      const page = await json(endpoint + '/' + run.id + '/jobs?offset=' + offset)
      if (revision !== jobRequest || currentRun()?.id !== run.id) return
      fill($('jobs'), page.jobs.map(job => [
        jobTypes[job.type], job.source || job.assetName || job.library, job.format, job.exportFormats?.toUpperCase(),
        jobStatuses[job.status], job.error,
      ].filter(Boolean).join(' · ')))
      $('prior').hidden = offset === 0
      $('next').hidden = page.nextOffset === null
      $('prior').onclick = () => void loadJobs(Math.max(0, offset - 30))
      $('next').onclick = () => void loadJobs(page.nextOffset)
      $('jobs').dataset.offset = offset
    } catch (error) {
      if (revision === jobRequest) fill($('jobs'), [error.message])
    }
  }

  async function write(action) {
    if (busy || !id) return
    const libraryId = id
    clearTimeout(timer)
    request++
    busy = true
    paint()
    try {
      await action()
      if (libraryId !== id) return
      dirty = false
      await refresh(true)
      void loadJobs()
    } catch (error) {
      if (libraryId === id) $('status').textContent = error.message
    } finally {
      busy = false
      preset.update(Boolean(state), false)
      $('start').disabled = dirty || !state?.revision || state.runs.some(run => !run.finishedAt)
      form.querySelector('button[type="submit"]').disabled = false
      renderRun()
    }
  }

  form.addEventListener('input', markDirty)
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
    void loadJobs()
  })
  $('job-panel').addEventListener('toggle', () => void loadJobs())

  function stop() {
    clearTimeout(timer)
    request++
    jobRequest++
    preset.reset()
  }
  function sync() {
    if (id !== library()) {
      stop()
      id = library()
      state = null
      dirty = false
      followLatest = true
      $('runs').replaceChildren()
      paint()
      $('status').textContent = id ? '' : 'Выберите библиотеку для настройки сценария.'
    }
    if (visible()) void refresh()
  }
  panel.addEventListener('toggle', () => panel.open ? sync() : stop())
  return { sync, stop, focus(runId) {
    requestedRun = runId
    if (state) {
      paint()
      void loadJobs()
    }
  } }
}
