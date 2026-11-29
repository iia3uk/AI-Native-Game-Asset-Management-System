import { importerError } from './errors.js'
import { tr, importerLocale, showImporterText } from './language.js'
import { sizeLabel } from '../catalog/format.js'

export function mountPackageExport({ record, json, post, chooseFolder, element, button }) {
  const panel = element('details')
  panel.className = 'package-export'
  const summary = element('summary', () => tr('Экспортировать в папку', 'Export to folder'))
  const selection = element('p', () => tr('Весь пакет', 'Entire package'))
  const label = element('label', () => tr('Папка назначения', 'Destination folder'))
  const input = element('input')
  input.type = 'text'
  input.className = 'control'
  input.autocomplete = 'off'
  input.addEventListener('input', resetPlan)
  label.append(input)
  const controls = element('div')
  controls.className = 'index-toolbar'
  const whole = button(() => tr('Выбрать весь пакет', 'Select entire package'), () => select(undefined, () => tr('Весь пакет', 'Entire package')))
  whole.hidden = true
  const inspect = button(() => tr('Составить план', 'Review export'), () => void run(true))
  const save = button(() => tr('Экспортировать', 'Export'), () => void run(false))
  save.hidden = true
  const status = element('p')
  status.setAttribute('role', 'status')
  const listing = element('details')
  listing.hidden = true
  const files = element('ul')
  listing.append(element('summary', () => tr('Файлы в плане', 'Files in plan')), files)
  let asset
  let plan
  let busy = false
  const pick = chooseFolder && button(() => tr('Выбрать папку', 'Choose folder'), async () => {
    if (busy) return
    pick.disabled = true
    try {
      const folder = await chooseFolder()
      if (folder && !busy) {
        input.value = folder
        resetPlan()
      }
    } catch (error) {
      showImporterText(status, () => importerError(error))
    } finally {
      pick.disabled = busy
    }
  })
  if (pick) controls.append(pick)
  controls.append(inspect, save, whole)
  panel.append(summary, selection, label, controls, status, listing)

  function resetPlan() {
    plan = undefined
    save.hidden = listing.hidden = true
    files.replaceChildren()
    showImporterText(status, '')
  }

  function select(ordinal, title) {
    if (busy) return
    asset = ordinal
    showImporterText(selection, title)
    whole.hidden = ordinal === undefined
    panel.open = true
    resetPlan()
  }

  async function run(preview) {
    if (busy || !preview && !plan) return
    if (!input.value.trim()) {
      showImporterText(status, () => tr('Укажите папку назначения.', 'Enter a destination folder.'))
      input.focus()
      return
    }
    busy = input.disabled = inspect.disabled = save.disabled = whole.disabled = true
    if (pick) pick.disabled = true
    if (preview) resetPlan()
    showImporterText(status, () => preview ? tr('Проверка файлов…', 'Checking files…') : tr('Копирование файлов…', 'Copying files…'))
    const route = '/api/index/jobs/' + record.id + (preview ? '/export-plan' : '/export')
    try {
      const result = await json(route, post({ destination: input.value.trim(), asset, key: plan?.key }))
      if (preview) {
        plan = result
        showImporterText(status, () => tr('Файлов: ', 'Files: ') + plan.files + ' · ' + sizeLabel(plan.bytes, importerLocale()) + ' · ' + plan.destination +
          (plan.unresolved ? tr(' · Неразрешённых зависимостей: ', ' · Unresolved dependencies: ') + plan.unresolved : '') +
          (['partial', 'unavailable'].includes(plan.dependencyStatus) ? tr(' · Сведения о зависимостях ограничены', ' · Dependency information is limited') : ''))
        files.replaceChildren(...plan.paths.map(path => element('li', path)))
        if (plan.paths.length < plan.files) files.append(element('li', () => tr('Всего файлов: ', 'Total files: ') + plan.files))
        save.hidden = listing.hidden = false
      } else {
        resetPlan()
        showImporterText(status, () => tr('Экспорт завершён · ', 'Export complete · ') + result.directory)
      }
    } catch (error) {
      resetPlan()
      showImporterText(status, () => importerError(error))
    } finally {
      busy = input.disabled = inspect.disabled = save.disabled = whole.disabled = false
      if (pick) pick.disabled = false
    }
  }

  return { panel, selectAsset(ordinal, title) {
    if (busy) return
    select(ordinal, title)
    input.focus()
  } }
}
