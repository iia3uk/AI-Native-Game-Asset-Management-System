import { tr, importerLabel, importerLocale, showImporterText } from './language.js'
const operationLabels = {
  planned: ['Запланирована', 'Planned'], confirmed: ['Подтверждена', 'Confirmed'], executing: ['Выполняется', 'In progress'],
  completed: ['Завершена', 'Completed'], 'partially-completed': ['Завершена частично', 'Partially completed'], cancelled: ['Отменена', 'Cancelled'], failed: ['Ошибка', 'Failed'],
}

const fileLabels = {
  moved: ['Перенесён в корзину', 'Moved to Recycle Bin'], 'not-attempted': ['Перенос не запускался', 'Move was never attempted'], pending: ['Ожидает проверки', 'Pending verification'],
  'in-progress': ['Перенос выполняется', 'Move in progress'], unconfirmed: ['Результат переноса неизвестен', 'Move result unknown'],
  unrecorded: ['Результат по файлу отсутствует в старой записи', 'This older record has no result for the file'],
  'verification-failed': ['Проверка исходника, проекта или файлов результата не пройдена', 'Source, project or output verification failed'],
  'source-changed': ['Исходник изменился перед переносом', 'The source changed before the move'], 'recycle-failed': ['Система не приняла файл в корзину', 'Windows could not recycle the file'],
  'export-unverified': ['Не удалось подтвердить экспорт', 'Export could not be verified'],
}

const options = { dateStyle: 'short', timeStyle: 'short' }
const dates = { ru: new Intl.DateTimeFormat('ru', options), en: new Intl.DateTimeFormat('en', options) }
const date = time => dates[importerLocale()].format(new Date(time))

export function mountCleanupHistory({ $, bridge, element, button }) {
  const panel = $('cleanup-history')
  if (!bridge?.cleanupHistory || !bridge.cleanupHistoryFiles) return () => {}
  const status = $('cleanup-history-status')
  const list = $('cleanup-history-operations')
  const actions = $('cleanup-history-actions')
  const reload = button(() => tr('Обновить журнал', 'Refresh history'), () => void load(null))
  const more = button(() => tr('Ещё операции', 'More operations'), () => void load(next))
  actions.append(reload, more)
  panel.hidden = false
  more.hidden = true
  let next = null
  let loading = false

  async function load(before) {
    if (loading) return
    loading = reload.disabled = more.disabled = true
    showImporterText(status, () => tr('Загрузка журнала…', 'Loading history…'))
    try {
      const page = await bridge.cleanupHistory(before)
      if (!page) throw new Error(tr('Журнал недоступен', 'History unavailable'))
      const rows = page.operations.map(operationRow)
      if (before === null) list.replaceChildren(...rows)
      else list.append(...rows)
      next = page.next
      more.hidden = next === null
      showImporterText(status, () => list.childElementCount ? '' : tr('Операций очистки пока нет.', 'No cleanup operations yet.'))
    } catch {
      showImporterText(status, () => tr('Не удалось открыть журнал очистки.', 'Could not open cleanup history.'))
    } finally {
      loading = reload.disabled = more.disabled = false
    }
  }

  function operationRow(operation) {
    const { engine, state, plannedAt, confirmedAt, finishedAt, total, moved, skipped, interrupted } = operation
    const row = element('li')
    const details = element('details')
    details.append(element('summary', () => [engine === 'unity' ? 'Unity' : 'Unreal', date(plannedAt),
      importerLabel(operationLabels, state), tr('Перенесено ', 'Moved ') + moved + tr(' из ', ' of ') + total].join(' · ')))
    const times = () => [
      confirmedAt && tr('Подтверждена ', 'Confirmed ') + date(confirmedAt),
      finishedAt && tr('Запись закрыта ', 'Recorded as closed ') + date(finishedAt),
      tr('Пропущено ', 'Skipped ') + skipped,
      interrupted && tr('Выполнение прервано', 'Operation interrupted'),
    ]
    details.append(element('p', () => times().filter(Boolean).join(' · ')))
    const files = element('ul')
    const fileStatus = element('p')
    fileStatus.setAttribute('role', 'status')
    const nextFiles = button(() => tr('Ещё файлы', 'More files'), () => void loadFiles())
    nextFiles.hidden = true
    details.append(files, fileStatus, nextFiles)
    row.append(details)
    let offset = 0
    let loadingFiles = false
    details.addEventListener('toggle', () => {
      if (details.open && !files.childElementCount) void loadFiles()
    })
    return row

    async function loadFiles() {
      if (loadingFiles || offset === null) return
      loadingFiles = nextFiles.disabled = true
      showImporterText(fileStatus, () => tr('Загрузка файлов…', 'Loading files…'))
      try {
        const page = await bridge.cleanupHistoryFiles(operation.id, offset)
        if (!page) throw new Error(tr('Запись недоступна', 'Record unavailable'))
        files.append(...page.files.map(({ path, result }) => {
          const item = element('li')
          item.append(element('strong', () => importerLabel(fileLabels, result)), element('div', path))
          return item
        }))
        offset = page.next
        nextFiles.hidden = offset === null
        showImporterText(fileStatus, () => files.childElementCount ? '' : tr('В этой операции нет файлов.', 'This operation has no files.'))
      } catch {
        nextFiles.hidden = false
        showImporterText(fileStatus, () => tr('Не удалось загрузить файлы операции.', 'Could not load the operation files.'))
      } finally {
        loadingFiles = nextFiles.disabled = false
      }
    }
  }

  const refresh = () => { if (panel.open) void load(null) }
  panel.addEventListener('toggle', refresh)
  return refresh
}
