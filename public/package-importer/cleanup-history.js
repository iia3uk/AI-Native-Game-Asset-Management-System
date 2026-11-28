const operationLabels = {
  planned: 'Запланирована', confirmed: 'Подтверждена', executing: 'Выполняется',
  completed: 'Завершена', 'partially-completed': 'Завершена частично', cancelled: 'Отменена', failed: 'Ошибка',
}

const fileLabels = {
  moved: 'Перенесён в корзину', 'not-attempted': 'Перенос не запускался', pending: 'Ожидает проверки',
  'in-progress': 'Перенос выполняется', unconfirmed: 'Результат переноса неизвестен',
  unrecorded: 'Результат по файлу отсутствует в старой записи',
  'verification-failed': 'Проверка исходника, проекта или файлов результата не пройдена',
  'source-changed': 'Исходник изменился перед переносом', 'recycle-failed': 'Система не приняла файл в корзину',
  'export-unverified': 'Не удалось подтвердить экспорт',
}

const date = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' })

export function mountCleanupHistory({ $, bridge, element, button }) {
  const panel = $('cleanup-history')
  if (!bridge?.cleanupHistory || !bridge.cleanupHistoryFiles) return () => {}
  const status = $('cleanup-history-status')
  const list = $('cleanup-history-operations')
  const actions = $('cleanup-history-actions')
  const reload = button('Обновить журнал', () => void load(null))
  const more = button('Ещё операции', () => void load(next))
  actions.append(reload, more)
  panel.hidden = false
  more.hidden = true
  let next = null
  let loading = false

  async function load(before) {
    if (loading) return
    loading = reload.disabled = more.disabled = true
    status.textContent = 'Загрузка журнала…'
    try {
      const page = await bridge.cleanupHistory(before)
      if (!page) throw new Error('Журнал недоступен')
      const rows = page.operations.map(operationRow)
      if (before === null) list.replaceChildren(...rows)
      else list.append(...rows)
      next = page.next
      more.hidden = next === null
      status.textContent = list.childElementCount ? '' : 'Операций очистки пока нет.'
    } catch {
      status.textContent = 'Не удалось открыть журнал очистки.'
    } finally {
      loading = reload.disabled = more.disabled = false
    }
  }

  function operationRow(operation) {
    const { engine, state, plannedAt, confirmedAt, finishedAt, total, moved, skipped, interrupted } = operation
    const row = element('li')
    const details = element('details')
    details.append(element('summary', [engine === 'unity' ? 'Unity' : 'Unreal', date.format(new Date(plannedAt)),
      operationLabels[state], 'Перенесено ' + moved + ' из ' + total].join(' · ')))
    const times = [
      confirmedAt && 'Подтверждена ' + date.format(new Date(confirmedAt)),
      finishedAt && 'Запись закрыта ' + date.format(new Date(finishedAt)),
      'Пропущено ' + skipped,
      interrupted && 'Выполнение прервано',
    ]
    details.append(element('p', times.filter(Boolean).join(' · ')))
    const files = element('ul')
    const fileStatus = element('p')
    fileStatus.setAttribute('role', 'status')
    const nextFiles = button('Ещё файлы', () => void loadFiles())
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
      fileStatus.textContent = 'Загрузка файлов…'
      try {
        const page = await bridge.cleanupHistoryFiles(operation.id, offset)
        if (!page) throw new Error('Запись недоступна')
        files.append(...page.files.map(({ path, result }) => {
          const item = element('li')
          item.append(element('strong', fileLabels[result]), element('div', path))
          return item
        }))
        offset = page.next
        nextFiles.hidden = offset === null
        fileStatus.textContent = files.childElementCount ? '' : 'В этой операции нет файлов.'
      } catch {
        nextFiles.hidden = false
        fileStatus.textContent = 'Не удалось загрузить файлы операции.'
      } finally {
        loadingFiles = nextFiles.disabled = false
      }
    }
  }

  const refresh = () => { if (panel.open) void load(null) }
  panel.addEventListener('toggle', refresh)
  return refresh
}
