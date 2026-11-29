import { importerError } from './errors.js'
import { tr, showImporterText } from './language.js'
import { formatLabel } from './formats.js'

export function mountPackageFolder({ $, scan, inspect, chooseFolder, batchSize }) {
  const get = id => $('folder-' + id)
  const input = get('path')
  const pick = get('pick')
  const search = get('search')
  const status = get('status')
  const list = get('results')
  const controls = get('controls')
  const previous = get('prev')
  const next = get('next')
  const analyze = get('inspect')
  let report
  let offset = 0
  let busy = false

  function updateSelection() {
    analyze.disabled = busy || !list.querySelector('input:checked')
  }

  function render() {
    const packages = report?.packages ?? []
    list.replaceChildren()
    for (const { path, format } of packages.slice(offset, offset + batchSize)) {
      const row = document.createElement('li')
      const label = document.createElement('label')
      const checkbox = document.createElement('input')
      checkbox.type = 'checkbox'
      checkbox.value = path
      checkbox.checked = true
      const caption = document.createElement('span')
      showImporterText(caption, () => ' ' + (path === '.' ? tr('Выбранная папка', 'Selected folder') : path) + ' · ' + formatLabel(format))
      label.append(checkbox, caption)
      row.append(label)
      list.append(row)
    }
    controls.hidden = !packages.length
    previous.disabled = offset === 0
    next.disabled = offset + batchSize >= packages.length
    showImporterText(get('page'), () => packages.length ?
      tr(`${offset + 1}–${Math.min(offset + batchSize, packages.length)} из ${packages.length}`, `${offset + 1}–${Math.min(offset + batchSize, packages.length)} of ${packages.length}`) : '')
    updateSelection()
  }

  async function find(path) {
    if (busy) return
    busy = search.disabled = pick.disabled = true
    report = null
    offset = 0
    render()
    showImporterText(status, () => tr('Поиск пакетов во вложенных папках…', 'Finding packages in subfolders…'))
    try {
      const found = await scan(path)
      report = found
      showImporterText(status, () => tr('Найдено пакетов и проектов: ', 'Packages and projects found: ') + found.packages.length + '.' +
        (found.truncated ? tr(' Достигнут лимит поиска. Для продолжения выберите вложенную папку.',
          ' Search limit reached. Choose a subfolder to continue.') : '') +
        (found.skipped ? tr(' Недоступных файлов и папок: ', ' Inaccessible files and folders: ') + found.skipped + '.' : ''))
    } catch (error) {
      showImporterText(status, () => importerError(error))
    } finally {
      busy = search.disabled = pick.disabled = false
      render()
    }
  }

  get('form').addEventListener('submit', event => {
    event.preventDefault()
    if (input.value.trim()) void find(input.value.trim())
  })
  if (chooseFolder) {
    pick.hidden = false
    pick.addEventListener('click', async () => {
      pick.disabled = true
      try {
        const path = await chooseFolder()
        if (path && !busy) {
          input.value = path
          await find(path)
        }
      } catch (error) {
        showImporterText(status, () => importerError(error))
      } finally {
        pick.disabled = busy
      }
    })
  }
  previous.addEventListener('click', () => { offset -= batchSize; render() })
  next.addEventListener('click', () => { offset += batchSize; render() })
  list.addEventListener('change', updateSelection)
  analyze.addEventListener('click', () => {
    const targets = Array.from(list.querySelectorAll('input:checked'), input => ({ root: report.root, path: input.value }))
    void inspect(targets)
  })
  return {
    stage(path) {
      if (busy || pick.disabled) return false
      input.value = path
      input.closest('details').open = true
      report = null
      offset = 0
      render()
      showImporterText(status, '')
      return true
    },
  }
}
