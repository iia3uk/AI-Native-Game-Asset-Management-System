const key = 'asset-viewer-language'
const selectors = new Set()
const updates = new Set()
const supported = value => value === 'en' ? 'en' : 'ru'
let language = 'ru'

try { language = supported(globalThis.localStorage?.getItem(key)) } catch { /* Storage can be disabled. */ }

export const workspaceLanguage = () => language

export function observeWorkspaceLanguage(render) {
  updates.add(render)
  render(language)
}

export function bindWorkspaceLanguage(select, render) {
  selectors.add(select)
  select.value = language
  observeWorkspaceLanguage(render)
  select.addEventListener('change', () => {
    const next = supported(select.value)
    if (next === language) {
      select.value = language
      return
    }
    language = next
    try { globalThis.localStorage?.setItem(key, language) } catch { /* Keep the current session usable. */ }
    for (const field of selectors) field.value = language
    for (const update of updates) update(language)
  })
}
