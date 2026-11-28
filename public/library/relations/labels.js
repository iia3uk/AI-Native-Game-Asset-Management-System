export const relationLabels = {
  ru: {
    title: 'Состав ассета', graph: 'Схема зависимостей', language: 'Язык схемы',
    current: 'Выбранный файл', shared: 'Связь с показанным файлом', fromFile: 'Ссылка из файла',
    fromPackage: 'Ссылка из отчёта импорта', other: 'Файлы группы без показанной связи',
    back: 'Назад к', loading: 'Загрузка связей…', reading: 'Чтение описания…', close: 'Закрыть описание',
    empty: 'Связанные файлы не обнаружены.', incomplete: 'Показана часть связей.',
    reportUnavailable: 'Отчёт импорта недоступен или изменился.', embedded: 'Встроено', issues: 'Проблемы со связями',
    roles: {
      model: 'Модель', texture: 'Текстура', material: 'Материал', animation: 'Анимация',
      skeleton: 'Скелет', collision: 'Коллизия', audio: 'Звук', buffer: 'Буфер геометрии', dependency: 'Зависимость',
    },
    states: {
      missing: 'Файл отсутствует', changed: 'Файл изменился', unindexed: 'Вне индекса', external: 'Внешняя ссылка',
      outside: 'За пределами библиотеки', unresolved: 'Ссылка не разрешена', ambiguous: 'Неоднозначная ссылка',
      unavailable: 'Недоступно', incomplete: 'Часть данных недоступна', excluded: 'Исключено при импорте',
    },
  },
  en: {
    title: 'Asset composition', graph: 'Dependency graph', language: 'Graph language',
    current: 'Selected file', shared: 'Link to a file already shown', fromFile: 'File reference',
    fromPackage: 'Import report reference', other: 'Group files without a displayed link',
    back: 'Back to', loading: 'Loading dependencies…', reading: 'Reading description…', close: 'Close description',
    empty: 'No related files found.', incomplete: 'Some relationships are omitted.',
    reportUnavailable: 'The import report is unavailable or has changed.', embedded: 'Embedded', issues: 'Dependency issues',
    roles: {
      model: 'Model', texture: 'Texture', material: 'Material', animation: 'Animation',
      skeleton: 'Skeleton', collision: 'Collision', audio: 'Audio', buffer: 'Geometry buffer', dependency: 'Dependency',
    },
    states: {
      missing: 'Missing file', changed: 'File has changed', unindexed: 'Outside the index', external: 'External reference',
      outside: 'Outside the library', unresolved: 'Unresolved reference', ambiguous: 'Ambiguous reference',
      unavailable: 'Unavailable', incomplete: 'Some data is unavailable', excluded: 'Excluded at import',
    },
  },
}
