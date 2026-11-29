import { tr, importerLabel } from './language.js'
const fidelity = {
  'original-preserved': ['В отчёте есть копия исходника', 'Source copy recorded in the report'],
  'partially-extracted': ['Восстановлено частично', 'Partially recovered'],
  'converted-with-limitations': ['Конвертация с ограничениями', 'Converted with limitations'],
  'dependencies-missing': ['Не все зависимости восстановлены', 'Some dependencies were not recovered'],
  'requires-engine': ['Требуется игровой редактор', 'Requires the game editor'],
  'unknown-fidelity': ['Полнота восстановления не подтверждена', 'Recovery completeness unverified'],
}

const cleanup = {
  protected: ['Исходник защищён', 'Source protected'],
  'eligible-for-archive': ['Можно проверить и сохранить контейнер', 'Container can be verified and archived'],
  'requires-review': ['Перенос только после проверки и подтверждения', 'Moving requires review and confirmation'],
  'not-eligible': ['Исходник не допущен к переносу', 'Source ineligible for moving'],
}

export function recoveryLabel(report) {
  if (!report) return ''
  const copy = report.original === 'recorded' && report.fidelity !== 'original-preserved' ? tr('Копия исходника указана в отчёте', 'The report identifies a source copy') :
    report.original === 'native-fragment' ? tr('Сохранён нативный блок', 'Native chunk retained') : null
  return [importerLabel(fidelity, report.fidelity), copy, importerLabel(cleanup, report.cleanup)].filter(Boolean).join(' · ')
}
