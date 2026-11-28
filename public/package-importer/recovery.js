const fidelity = {
  'original-preserved': 'В отчёте есть копия исходника',
  'partially-extracted': 'Восстановлено частично',
  'converted-with-limitations': 'Конвертация с ограничениями',
  'dependencies-missing': 'Не все зависимости восстановлены',
  'requires-engine': 'Требуется игровой редактор',
  'unknown-fidelity': 'Полнота восстановления не подтверждена',
}

const cleanup = {
  protected: 'Исходник защищён',
  'eligible-for-archive': 'Можно проверить и сохранить контейнер',
  'requires-review': 'Перенос только после проверки и подтверждения',
  'not-eligible': 'Исходник не допущен к переносу',
}

export function recoveryLabel(report) {
  if (!report) return ''
  const copy = report.original === 'recorded' && report.fidelity !== 'original-preserved' ? 'Копия исходника указана в отчёте' :
    report.original === 'native-fragment' ? 'Сохранён нативный блок' : null
  return [fidelity[report.fidelity], copy, cleanup[report.cleanup]].filter(Boolean).join(' · ')
}
