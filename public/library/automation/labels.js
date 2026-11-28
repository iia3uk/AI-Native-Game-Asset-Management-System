export const phaseLabels = {
  ru: {
    scan: 'Сканирование', import: 'Импорт пакетов', preview: 'Индексация результатов и миниатюры',
    report: 'Подготовка отчёта', complete: 'Завершено', partial: 'Завершено с ошибками',
    failed: 'Ошибка', cancelled: 'Остановлено',
  },
  en: {
    scan: 'Scanning', import: 'Importing packages', preview: 'Indexing outputs and thumbnails',
    report: 'Preparing report', complete: 'Completed', partial: 'Completed with errors',
    failed: 'Failed', cancelled: 'Stopped',
  },
}

export const automationLabels = {
  ru: {
    title: 'Автоматизация', language: 'Язык',
    trigger: 'Триггер', enabled: 'Запускать автоматически', when: 'Когда', change: 'При изменении файлов',
    interval: 'По расписанию', intervalMinutes: 'Интервал, мин',
    importConditions: 'Условия импорта', unitySerialized: 'Бинарные Unity',
    packageFolder: 'Подпапка', wholeLibrary: 'Вся библиотека', packageSize: 'Макс. размер, МиБ', anySize: 'Любой',
    metadata: 'Метаданные для миниатюр и дубликатов', category: 'Категория', anyCategory: 'Любая',
    tag: 'Ручной тег', anyTag: 'Любой', review: 'Отбор', anyReview: 'Любая отметка',
    unreviewed: 'Без отметки', candidate: 'Подходит', later: 'Позже', excluded: 'Исключить',
    actions: 'Действия после индексации', imports: 'Импортировать пакеты',
    conversion: 'Конвертация моделей', combined: 'GLB и FBX через Blender',
    previews: 'Миниатюры', kind: 'Тип', all: 'Все поддерживаемые', model: 'Модели', image: 'Текстуры',
    duplicates: 'Дубликаты в отчёте', save: 'Сохранить сценарий', start: 'Запустить сейчас',
    download: 'Скачать шаблон', upload: 'Загрузить шаблон…',
    runs: 'Запуски', cancel: 'Остановить запуск', retry: 'Повторить ошибки', jobs: 'Задания запуска',
    previous: 'Назад', next: 'Дальше',
    downloadDone: 'Шаблон скачан.', uploadDone: 'Шаблон загружен в форму. Проверьте и сохраните сценарий.',
    presetSize: 'Файл шаблона не должен превышать 8 КиБ.', presetJson: 'Не удалось прочитать JSON шаблона.',
    selectLibrary: 'Выберите библиотеку для настройки сценария.',
    nextRun: date => 'Следующий запуск · ' + date,
    triggers: { initial: 'Первый запуск', change: 'Изменение файлов', interval: 'По расписанию', manual: 'Вручную' },
    sourceFiles: count => 'Файлов в исходной библиотеке: ' + count,
    changedPackages: count => 'Изменившиеся составные пакеты: ' + count,
    checkedLibraries: count => 'Проверено библиотек: ' + count,
    similarityCoverage: (indexed, eligible) => 'Подготовлено для поиска похожих: ' + indexed + ' из ' + eligible,
    duplicateGroups: (bytes, geometry, visual) => 'Группы дубликатов · побайтовые ' + bytes +
      ' · геометрия ' + geometry + ' · миниатюры ' + visual,
  },
  en: {
    title: 'Automation', language: 'Language',
    trigger: 'Trigger', enabled: 'Run automatically', when: 'When', change: 'On file changes',
    interval: 'On a schedule', intervalMinutes: 'Interval, min',
    importConditions: 'Import conditions', unitySerialized: 'Unity binary files',
    packageFolder: 'Subfolder', wholeLibrary: 'Entire library', packageSize: 'Max. size, MiB', anySize: 'Any',
    metadata: 'Metadata for thumbnails and duplicates', category: 'Category', anyCategory: 'Any',
    tag: 'Manual tag', anyTag: 'Any', review: 'Review', anyReview: 'Any review status',
    unreviewed: 'Unreviewed', candidate: 'Candidate', later: 'Review later', excluded: 'Excluded',
    actions: 'Actions after indexing', imports: 'Import packages',
    conversion: 'Model conversion', combined: 'GLB and FBX via Blender',
    previews: 'Thumbnails', kind: 'Type', all: 'All supported files', model: 'Models', image: 'Textures',
    duplicates: 'Include duplicates in report', save: 'Save workflow', start: 'Run now',
    download: 'Download preset', upload: 'Load preset…',
    runs: 'Runs', cancel: 'Stop run', retry: 'Retry failed jobs', jobs: 'Run jobs',
    previous: 'Previous', next: 'Next',
    downloadDone: 'Preset downloaded.', uploadDone: 'Preset loaded into the draft. Review and save the workflow.',
    presetSize: 'The preset file must be 8 KiB or smaller.', presetJson: 'Could not read the preset JSON.',
    selectLibrary: 'Select a library to configure a workflow.',
    nextRun: date => 'Next run · ' + date,
    triggers: { initial: 'First run', change: 'File changes', interval: 'Scheduled', manual: 'Manual' },
    sourceFiles: count => 'Files in source library: ' + count,
    changedPackages: count => 'Changed packages with companion files: ' + count,
    checkedLibraries: count => 'Libraries checked: ' + count,
    similarityCoverage: (indexed, eligible) => 'Ready for similarity search: ' + indexed + ' of ' + eligible,
    duplicateGroups: (bytes, geometry, visual) => 'Duplicate groups · exact copies ' + bytes +
      ' · geometry ' + geometry + ' · thumbnails ' + visual,
  },
}

const englishErrors = {
  'automation-invalid-id': 'Invalid identifier.',
  'automation-library-disconnected': 'The library is disconnected.',
  'automation-state-required': 'Specify the workflow state and revision.',
  'automation-settings-or-preset': 'Provide either workflow settings or a preset.',
  'automation-import-source-required': 'Choose an original package folder for automatic imports.',
  'automation-stale-revision': 'The workflow settings have already changed.',
  'automation-rule-required': 'Save the workflow first.',
  'automation-run-completed': 'The workflow run has already finished.',
  'automation-run-not-found': 'The workflow run was not found.',
  'automation-invalid-page': 'Invalid job page.',
  'automation-retry-unavailable': 'This run cannot be retried at the moment.',
  'automation-no-failed-jobs': 'No jobs are available to retry.',
  'automation-relative-subfolder': 'Enter a subfolder relative to the library.',
  'automation-invalid-asset-filter': 'Invalid asset conditions.',
  'automation-invalid-review': 'Invalid review status.',
  'automation-settings-required': 'Provide workflow settings.',
  'automation-invalid-settings': 'Invalid workflow settings.',
  'automation-invalid-filter-text': 'Check the category and tag lengths.',
  'automation-invalid-preset': 'Choose a version 1 workflow preset.',
}

export function automationErrorText(locale, error) {
  if (locale === 'en' && Object.hasOwn(englishErrors, error.code)) return englishErrors[error.code]
  return error.message
}
