const roles = {
  model: 'Модель', texture: 'Текстура', material: 'Материал', animation: 'Анимация',
  skeleton: 'Скелет', collision: 'Коллизия', audio: 'Звук', buffer: 'Буфер геометрии', dependency: 'Зависимость',
}
const states = {
  missing: 'Файл отсутствует', changed: 'Файл изменился', unindexed: 'Вне индекса', external: 'Внешняя ссылка',
  outside: 'За пределами библиотеки', unresolved: 'Ссылка не разрешена', ambiguous: 'Неоднозначная ссылка',
  unavailable: 'Недоступно', incomplete: 'Часть данных недоступна', excluded: 'Исключено при импорте',
}

const node = (tag, text) => {
  const element = document.createElement(tag)
  if (text !== undefined) element.textContent = text
  return element
}

export function mountAssetRelations(panel, { json, openAsset }) {
  const summary = panel.querySelector('summary')
  const status = panel.querySelector('[role="status"]')
  const list = panel.querySelector('ul')
  const description = panel.querySelector('pre')
  let selectedId
  let groupRequest
  let documentRequest

  function reset() {
    groupRequest?.abort()
    documentRequest?.abort()
    list.replaceChildren()
    description.hidden = true
    description.textContent = ''
    summary.textContent = 'Состав ассета'
    status.textContent = ''
  }

  async function openDocument(key) {
    documentRequest?.abort()
    const controller = documentRequest = new AbortController()
    description.hidden = true
    status.textContent = 'Чтение описания…'
    try {
      const url = '/api/index/assets/' + selectedId + '/related-document?' + new URLSearchParams({ path: key })
      const result = await json(url, { signal: controller.signal })
      if (controller.signal.aborted) return
      status.textContent = result.name
      description.textContent = JSON.stringify(result.data, null, 2)
      description.hidden = false
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.message
    }
  }

  function entry(item) {
    const row = node('li')
    const label = [roles[item.role], Number.isInteger(item.lod) && 'LOD ' + item.lod,
      states[item.status]].filter(Boolean).join(' · ')
    const target = item.assetId ? () => openAsset(item.assetId) :
      item.document ? () => void openDocument(item.document) : null
    if (target) {
      const button = node('button', item.name)
      button.type = 'button'
      button.className = 'control'
      button.title = item.path
      button.addEventListener('click', target)
      row.append(button, node('small', label))
    } else {
      row.append(node('span', item.name), node('small', label))
    }
    return row
  }

  async function load() {
    reset()
    if (!selectedId || !panel.open) return
    const controller = groupRequest = new AbortController()
    status.textContent = 'Загрузка связей…'
    try {
      const group = await json('/api/index/assets/' + selectedId + '/related', { signal: controller.signal })
      if (controller.signal.aborted) return
      const rows = group.members.map(entry)
      for (const { role, count } of group.embedded) rows.push(node('li', roles[role] + ' · встроено · ' + count))
      for (const { role, status, count, lods } of group.issues) {
        rows.push(node('li', [roles[role], states[status] ?? 'Связь недоступна',
          lods ? 'LOD ' + lods.join(', ') : count].join(' · ')))
      }
      list.replaceChildren(...rows)
      if (group.members.length) summary.textContent += ' · ' + group.members.length
      status.textContent = [
        rows.length === 0 && 'Связанные файлы не обнаружены.',
        ['unavailable', 'report-unavailable'].includes(group.packageStatus) && 'Отчёт импорта недоступен или изменился.',
        group.truncated && 'Показана часть связей.',
      ].filter(Boolean).join(' ')
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.message
    }
  }

  panel.addEventListener('toggle', () => void load())
  return {
    select(id) {
      if (id === selectedId) return
      reset()
      selectedId = id
      panel.open = false
      panel.hidden = !id
    },
    refresh() { if (panel.open) void load() },
  }
}
