import { tr, showImporterText } from './language.js'
import { cleanupMessage } from './cleanup.js'

const route = '/api/index/folder-run'
const isActive = run => ['running', 'cleanup', 'reviewing'].includes(run?.phase)

function statusMessage(run) {
  if (run.phase === 'cancelled') return tr('Обработка папки отменена. Исходники оставлены.', 'Folder processing cancelled. Sources kept.')
  if (run.phase === 'failed') return run.error
  if (run.phase === 'done') return cleanupMessage(run.cleanup)
  if (run.phase === 'cleanup') return tr('Проверка исходников и результатов импорта…', 'Verifying sources and import results…')
  if (run.phase === 'reviewing') return tr('Обработка завершена. Исходники можно оставить или проверить для очистки.', 'Processing complete. You can keep the sources or review them for cleanup.')
  if (run.step === 'discover') return tr('Анализ выбранной папки…', 'Inspecting the selected folder…')
  const action = run.status === 'pausing' ? tr('Приостановка обработки папки', 'Pausing folder processing') :
    run.status === 'paused' ? tr('Обработка папки на паузе', 'Folder processing paused') :
      run.step === 'export' ? tr('Экспорт результата', 'Exporting results') : run.step === 'scan' ? tr('Индексация результата', 'Indexing results') : tr('Обработка папки', 'Processing folder')
  return action + ' · ' + (run.position + 1) + tr(' из ', ' of ') + run.total
}

export function mountFolderProcessing({ get, bridge, json, post, importOptions, refresh, openIndex, runLocked, refreshCleanupHistory }) {
  if (!bridge?.cleanupFolderRun || !bridge.chooseFolder) return
  const section = get('source-cleanup')
  const index = section.closest('dialog')
  const source = get('process-source')
  const destination = get('process-destination')
  const shared = get('process-shared')
  const sourcePick = get('process-source-pick')
  const destinationPick = get('process-destination-pick')
  const process = get('process-cleanup')
  const quick = get('process-folder-quick')
  const quickOptions = get('process-quick-options')
  const review = get('review-folder-cleanup')
  const leave = get('leave-folder-cleanup')
  const status = get('cleanup-status')
  const output = get('process-output')
  const controls = [source, destination, sourcePick, destinationPick, process]
  const setStatus = message => { showImporterText(status, message) }
  let run
  let polling = false
  let busy = false
  let submitting = false
  let submission = 0
  let timer
  let lastUpdate
  let draft = false
  section.hidden = quick.hidden = false

  function updateControls(next = run) {
    const active = isActive(next)
    quick.disabled = submitting
    showImporterText(quick, () => active ? tr('Ход импорта UE / Unity', 'UE / Unity import progress') : tr('Импорт UE / Unity…', 'Import UE / Unity…'))
    for (const control of controls) control.disabled = active || submitting
    shared.disabled = active || submitting || !destination.value.trim()
  }

  function display(next) {
    if (next && next.id !== run?.id && (!draft || isActive(next))) {
      draft = false
      source.value = next.source
      destination.value = next.destination ?? ''
      shared.checked = next.shared
    }
    if (isActive(next)) section.open = true
    updateControls(next)
    review.hidden = leave.hidden = busy || next?.phase !== 'reviewing'
    if (!next) return
    run = next
    const label = () => next.shared ? tr('Библиотека', 'Library') : tr('Экспорт', 'Export')
    showImporterText(output, () => next.exported > 1 ? (next.shared ? tr('Библиотека · Пакетов: ', 'Library · Packages: ') : tr('Экспортировано пакетов · ', 'Packages exported · ')) +
      next.exported + ' · ' + (next.storagePath ?? next.destination) :
      next.firstExport ? label() + ' · ' + next.firstExport : '')
    const checking = busy
    setStatus(() => {
      const message = checking ? tr('Проверка исходников и результатов импорта…', 'Verifying sources and import results…') : statusMessage(next)
      const reused = next.reused ? tr(' · Использовано ', ' · Reused ') +
        (next.shared ? tr('готовых импортов', 'existing imports') : tr('готовых экспортов', 'existing exports')) + ': ' + next.reused : ''
      const failure = next.failureCount && next.phase !== 'failed'
        ? tr(' · Ошибок обработки ', ' · Processing errors: ') + next.failureCount + ' · ' + next.firstFailure.path + ' · ' + next.firstFailure.error
        : ''
      return message + reused + failure
    })
    const update = [next.id, next.phase, next.position, next.step, next.status].join('/')
    if (update !== lastUpdate) {
      lastUpdate = update
      void refresh()
    }
  }

  async function cleanup(id, action) {
    if (busy) return
    busy = true
    display(run)
    try { return await bridge.cleanupFolderRun(id, action) }
    catch (error) { setStatus(error.message) }
    finally {
      busy = false
      if (action === 'review') refreshCleanupHistory()
    }
  }

  async function poll() {
    if (polling) return
    clearTimeout(timer)
    polling = true
    try {
      if (submitting) {
        timer = setTimeout(poll, 1000)
        return
      }
      const currentSubmission = submission
      const { run: next } = await json(route)
      if (submitting || currentSubmission !== submission) {
        timer = setTimeout(poll, 1000)
        return
      }
      display(next)
      if (next?.phase === 'cleanup') {
        const result = await cleanup(next.id, 'offer')
        if (result?.status === 'failed') setStatus(() => cleanupMessage(result))
        timer = setTimeout(poll, 300)
      } else if (next?.phase === 'running' || busy) timer = setTimeout(poll, 1000)
      else if (next?.phase === 'reviewing') timer = setTimeout(poll, 3000)
    } catch (error) {
      setStatus(error.message)
      timer = setTimeout(poll, 3000)
    } finally { polling = false }
  }

  function setFolder(input, folder) {
    draft = true
    if (input === destination) shared.checked = true
    input.value = folder
    input.dispatchEvent(new Event('input'))
  }

  for (const [button, input] of [[sourcePick, source], [destinationPick, destination]]) {
    button.addEventListener('click', () => void runLocked(async () => {
      try {
        const folder = await bridge.chooseFolder()
        if (folder) setFolder(input, folder)
      } catch (error) { setStatus(error.message) }
    }))
  }

  destination.addEventListener('input', () => {
    if (!isActive(run) && !submitting && destination.value.trim() && shared.disabled) shared.checked = true
    updateControls()
  })

  function openFolderPanel() {
    section.open = true
    openIndex()
    section.querySelector('summary').focus()
  }

  function showProgress() {
    get('importer').open = true
    openFolderPanel()
  }

  index.addEventListener('close', () => {
    if (!index.open) quickOptions.hidden = true
  })

  function prepareQuick(path) {
    draft = true
    source.value = path
    destination.value = run?.shared ? run.destination : ''
    shared.checked = Boolean(destination.value)
    quickOptions.hidden = false
    showImporterText(output, '')
    setStatus('')
    openFolderPanel()
    updateControls()
  }

  quick.addEventListener('click', () => void runLocked(async () => {
    if (isActive(run)) return showProgress()
    quick.disabled = true
    try {
      const path = await bridge.chooseFolder()
      if (isActive(run)) return showProgress()
      if (!path) return
      prepareQuick(path)
    } catch (error) {
      openFolderPanel()
      setStatus(error.message)
    } finally { updateControls() }
  }))

  get('process-folder-form').addEventListener('submit', event => {
    event.preventDefault()
    if (process.disabled) return
    void runLocked(async () => {
      const quickSetup = !quickOptions.hidden
      submitting = true
      submission++
      updateControls()
      let started
      try {
        const path = source.value.trim() || await bridge.chooseFolder()
        if (!path) return
        source.value = path
        showImporterText(output, '')
        setStatus(() => tr('Запуск обработки папки…', 'Starting folder processing…'))
        const { mode, formats, editorVersion: unityVersion } = quickSetup
          ? { mode: 'auto', formats: ['fbx', 'glb'] }
          : importOptions('unitypackage')
        const unrealVersion = quickSetup ? undefined : importOptions('unreal-content').editorVersion
        const target = destination.value.trim()
        const response = await json(route, post({ path, destination: target,
          shared: Boolean(target && shared.checked),
          mode, formats, unityVersion, unrealVersion }))
        started = response.run
      } catch (error) { setStatus(error.message) }
      finally {
        submitting = false
        if (started) {
          draft = false
          if (quickSetup && index.open) showProgress()
          quickOptions.hidden = true
          display(started)
          void poll()
        } else updateControls()
      }
    })
  })

  for (const [button, action] of [[review, 'review'], [leave, 'leave']]) {
    button.addEventListener('click', async () => {
      if (!run) return
      await cleanup(run.id, action)
      void poll()
    })
  }
  void poll()
  return {
    stage(path, target) {
      if (submitting || busy || isActive(run)) return false
      if (target === 'quick') prepareQuick(path)
      else {
        setFolder(target === 'destination' ? destination : source, path)
        openFolderPanel()
      }
      return true
    },
  }
}
