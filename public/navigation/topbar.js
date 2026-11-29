import { counted } from '../catalog/format.js'
import { observeWorkspaceLanguage } from '../shared/workspace-language.js'

const labels = {
  ru: {
    caption: 'Библиотека ассетов', sections: 'Разделы приложения', overview: 'Обзор', local: 'Локальные папки',
    index: 'Индекс', projects: 'Проекты', assistant: 'Помощник', queue: 'Очередь', importer: 'Импорт UE / Unity…',
    demo: 'Демобиблиотека', settings: 'Настройки', loading: 'Проверка каталога…', unavailable: 'Каталог недоступен',
    folders: (models, roots) => counted(models, 'модель', 'модели', 'моделей') + ' · ' + counted(roots, 'ветка', 'ветки', 'веток'),
    packs: (models, packs, number) => number(packs) + ' наборов · ' + number(models) + ' 3D-файлов',
  },
  en: {
    caption: 'Asset library', sections: 'Application sections', overview: 'Overview', local: 'Local folders',
    index: 'Asset Index', projects: 'Projects', assistant: 'Assistant', queue: 'Queue', importer: 'Import UE / Unity…',
    demo: 'Demo library', settings: 'Settings', loading: 'Checking the catalog…', unavailable: 'Catalog unavailable',
    folders: (models, roots, number) => number(models) + (models === 1 ? ' model' : ' models') + ' · ' +
      number(roots) + (roots === 1 ? ' folder' : ' folders'),
    packs: (models, packs, number) => number(packs) + (packs === 1 ? ' pack' : ' packs') + ' · ' +
      number(models) + (models === 1 ? ' 3D file' : ' 3D files'),
  },
}

export function mountTopbar(header) {
  const stats = header.querySelector('#library-stats')
  let locale
  let totals
  let failed = false
  function renderStats() {
    const text = labels[locale]
    if (!totals) {
      stats.textContent = failed ? text.unavailable : text.loading
      return
    }
    const number = new Intl.NumberFormat(locale)
    const { models, packs, roots } = totals
    stats.textContent = roots === null ? text.packs(models, packs, number.format) : text.folders(models, roots, number.format)
  }
  observeWorkspaceLanguage(language => {
    locale = language
    header.lang = language
    const text = labels[language]
    header.querySelector('nav').setAttribute('aria-label', text.sections)
    for (const node of header.querySelectorAll('[data-nav-label]')) node.textContent = text[node.dataset.navLabel]
    renderStats()
  })
  return {
    show(value) {
      totals = value
      failed = value === null
      renderStats()
    },
  }
}
