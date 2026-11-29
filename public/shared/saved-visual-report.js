const formats = new Set(['glb', 'gltf', 'vrm', 'obj', 'png'])
export const supportsVisualReport = ext => formats.has(ext)

export function mountSavedVisualReport(panel) {
  const summary = panel.querySelector('[data-summary]')
  const tags = panel.querySelector('[data-tags]')
  const suggestions = panel.querySelector('[data-suggestions]')
  const provenance = panel.querySelector('[data-provenance]')
  return function render(result, { language, locale }) {
    panel.hidden = !result
    panel.lang = language
    summary.textContent = result?.summary ?? ''
    tags.textContent = result?.tags.join(' · ') ?? ''
    suggestions.replaceChildren(...(result?.suggestions ?? []).map(text => {
      const item = document.createElement('li')
      item.textContent = text
      return item
    }))
    provenance.textContent = result ? [result.model, result.host, new Date(result.analyzedAt).toLocaleString(locale)].join(' · ') : ''
    // Provenance is formatted in the interface locale, while the report keeps its saved language.
    provenance.lang = locale
  }
}
