import { observeWorkspaceLanguage, workspaceLanguage } from '../shared/workspace-language.js'
import { counted, label } from '../catalog/format.js'
import { localizedError } from '../shared/error-labels.js'
import { viewerFormLabels } from './form-labels.js'

const renderers = new WeakMap()
const titles = new WeakMap()
export const viewerLocale = workspaceLanguage
export const tr = (ru, en) => viewerLocale() === 'en' ? en : ru

const numbers = { ru: new Intl.NumberFormat('ru'), en: new Intl.NumberFormat('en') }
export const viewerCount = amount => numbers[viewerLocale()].format(amount)
export const viewerQuantity = (amount, one, few, many, singular, plural) => viewerLocale() === 'en'
  ? viewerCount(amount) + ' ' + (amount === 1 ? singular : plural)
  : counted(amount, one, few, many)

export function showViewerText(node, render) {
  if (typeof render !== 'function') {
    node.removeAttribute('data-viewer-live')
    renderers.delete(node)
    node.textContent = render ?? ''
    return
  }
  const value = document.createTextNode(render() ?? '')
  node.replaceChildren(value)
  renderers.set(node, { value, render })
  node.setAttribute('data-viewer-live', '')
}

export function showViewerTitle(node, render) {
  titles.set(node, render)
  node.setAttribute('data-viewer-live-title', '')
  node.title = render()
}

export function viewerLabel(tag, className, render) {
  const node = label(tag, className)
  showViewerText(node, render)
  return node
}

export function viewerOption(render, value) {
  const option = viewerLabel('option', '', render)
  option.value = value
  return option
}

export function viewerError(render) {
  return Object.assign(new Error(render()), { viewerMessage: render })
}

const folderErrors = {
  'folder-path-required': 'Enter the full path to a folder on this computer.',
  'folder-path-not-local': 'Choose a folder on a local drive.',
  'folder-path-is-file': 'This path points to a file. Choose a folder.',
  'folder-path-unavailable': 'The folder is missing or unavailable.',
  'folder-closed': 'The folder is closed. Choose it again.',
}

export const errorText = error => error.viewerMessage?.() ?? localizedError(error, viewerLocale(), folderErrors)

export function mountViewerLanguage(update) {
  observeWorkspaceLanguage(locale => {
    const labels = viewerFormLabels[locale]
    for (const node of document.querySelectorAll('[data-viewer-label]')) node.textContent = labels[node.dataset.viewerLabel]
    for (const node of document.querySelectorAll('[data-viewer-aria]')) node.setAttribute('aria-label', labels[node.dataset.viewerAria])
    for (const node of document.querySelectorAll('[data-viewer-title]')) node.title = labels[node.dataset.viewerTitle]
    for (const node of document.querySelectorAll('[data-viewer-placeholder]')) node.placeholder = labels[node.dataset.viewerPlaceholder]
    for (const node of document.querySelectorAll('[data-viewer-live]')) {
      const entry = renderers.get(node)
      if (entry) entry.value.data = entry.render() ?? ''
    }
    for (const node of document.querySelectorAll('[data-viewer-live-title]')) {
      const render = titles.get(node)
      if (render) node.title = render()
    }
    update(locale)
  })
}
