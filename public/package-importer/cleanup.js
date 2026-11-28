import { sizeLabel } from '../catalog/format.js'

export function cleanupMessage(result) {
  const skippedExports = result?.skippedExports
    ? ' · Экспорт не подтверждён для пакетов: ' + result.skippedExports : ''
  const messages = {
    protected: 'Файлы проекта или служебной папки защищены',
    'requires-archive': 'Контейнер оставлен. Для него доступна проверенная архивная копия через «Архив исходников»',
    'dependencies-missing': 'Не удалось подтвердить зависимости пакета',
    partial: 'В пакете есть необработанные ресурсы',
    'not-eligible': 'Не удалось подтвердить исходники или резервные копии',
  }
  const reasons = Object.entries(result?.ineligible ?? {}).map(([code, count]) => messages[code] + ' (' + count + ')')
  const details = (reasons.length ? ' · ' + reasons.join(' · ') : '') + skippedExports +
    (result?.interrupted ? ' · Операция прервалась. Число переносов подтверждено журналом.' : '')
  switch (result?.status) {
    case 'partially-completed':
    case 'completed':
      return 'В корзине · ' + result.moved + ' · ' + sizeLabel(result.bytes) +
        (result.skipped ? ' · Не удалось перенести ' + result.skipped : '') + details
    case 'cancelled': return 'Исходники оставлены.' + details
    case 'empty': return 'Нет исходников с проверенными копиями для переноса.' + details
    case 'busy': return 'Уже выполняется проверка исходников.'
    default: return 'Не удалось проверить или перенести исходники.' + details
  }
}

export async function requestPackageCleanup(bridge, ids, status) {
  status.textContent = 'Проверка исходников и результатов импорта…'
  try {
    status.textContent = cleanupMessage(await bridge.cleanupSource(ids))
  } catch (error) {
    status.textContent = error.message
  }
}
