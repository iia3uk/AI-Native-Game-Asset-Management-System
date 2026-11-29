import { observeWorkspaceLanguage } from '../shared/workspace-language.js'
import { formLabels } from './form-labels.js'

let locale = 'ru'
const renderers = new WeakMap()

export const importerLocale = () => locale
export const tr = (ru, en) => locale === 'en' ? en : ru

export function importerLabel(table, key) {
  const entry = Object.hasOwn(table, key) ? table[key] : undefined
  return Array.isArray(entry) ? tr(...entry) : entry
}

export function showImporterText(node, text) {
  if (typeof text === 'function') {
    const value = document.createTextNode(text() ?? '')
    renderers.set(node, { value, text })
    node.setAttribute('data-importer-live', '')
    node.replaceChildren(value)
  } else {
    renderers.delete(node)
    node.removeAttribute('data-importer-live')
    node.textContent = text ?? ''
  }
}

export function observeImporterLanguage() {
  observeWorkspaceLanguage(language => {
    locale = language
    for (const node of document.querySelectorAll('[data-importer-label]')) {
      node.textContent = formLabels[locale][node.dataset.importerLabel]
    }
    for (const node of document.querySelectorAll('[data-importer-aria]')) {
      node.setAttribute('aria-label', formLabels[locale][node.dataset.importerAria])
    }
    for (const node of document.querySelectorAll('[data-importer-placeholder]')) {
      node.placeholder = formLabels[locale][node.dataset.importerPlaceholder]
    }
    for (const node of document.querySelectorAll('[data-importer-live]')) {
      const render = renderers.get(node)
      if (render) render.value.data = render.text() ?? ''
    }
  })
}
