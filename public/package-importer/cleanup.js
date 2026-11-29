import { tr, importerLocale, importerLabel, showImporterText } from './language.js'
import { sizeLabel } from '../catalog/format.js'

export function cleanupMessage(result) {
  const skippedExports = result?.skippedExports
    ? tr(' · Экспорт не подтверждён для пакетов: ', ' · Exports unverified for packages: ') + result.skippedExports : ''
  const messages = {
    protected: ['Файлы проекта или служебной папки защищены', 'Project and application folders are protected'],
    'requires-archive': ['Контейнер оставлен. Для него доступна проверенная архивная копия через «Архив исходников»', 'The container was kept. A verified copy is available under Source archive'],
    'dependencies-missing': ['Не удалось подтвердить зависимости пакета', 'Package dependencies could not be verified'],
    partial: ['В пакете есть необработанные ресурсы', 'The package contains unprocessed assets'],
    'not-eligible': ['Не удалось подтвердить исходники или резервные копии', 'The source files or their copies could not be verified'],
  }
  const reasons = Object.entries(result?.ineligible ?? {}).map(([code, count]) => importerLabel(messages, code) + ' (' + count + ')')
  const details = (reasons.length ? ' · ' + reasons.join(' · ') : '') + skippedExports +
    (result?.interrupted ? tr(' · Операция прервалась. Число переносов подтверждено журналом.', ' · The operation was interrupted. The journal records the confirmed moves.') : '')
  switch (result?.status) {
    case 'partially-completed':
    case 'completed':
      return tr('В корзине · ', 'In Recycle Bin · ') + result.moved + ' · ' + sizeLabel(result.bytes, importerLocale()) +
        (result.skipped ? tr(' · Не удалось перенести ', ' · Could not move ') + result.skipped : '') + details
    case 'cancelled': return tr('Исходники оставлены.', 'Sources kept.') + details
    case 'empty': return tr('Нет исходников с проверенными копиями для переноса.', 'No source files have verified copies eligible for moving.') + details
    case 'busy': return tr('Уже выполняется проверка исходников.', 'Source verification is already running.')
    default: return tr('Не удалось проверить или перенести исходники.', 'Could not verify or move the source files.') + details
  }
}

export async function requestPackageCleanup(bridge, ids, status) {
  showImporterText(status, () => tr('Проверка исходников и результатов импорта…', 'Verifying sources and import results…'))
  try {
    const result = await bridge.cleanupSource(ids)
    showImporterText(status, () => cleanupMessage(result))
  } catch (error) {
    showImporterText(status, error.message)
  }
}
