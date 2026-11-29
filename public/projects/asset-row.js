import { projectLabels } from './labels.js'

export function projectAssetRow(asset, { enabled, select, inspect, preview }) {
  const row = document.createElement('li')
  const checkbox = document.createElement('input')
  checkbox.type = 'checkbox'
  checkbox.value = asset.id
  checkbox.disabled = !enabled
  checkbox.addEventListener('change', () => select(asset.id, checkbox.checked))

  const content = document.createElement('div')
  const title = document.createElement('strong')
  title.textContent = asset.name
  const path = document.createElement('small')
  path.textContent = asset.library + ' / ' + asset.path
  const evidence = document.createElement('small')
  content.append(title, path, evidence)

  const buttons = document.createElement('div')
  buttons.className = 'projects-result-buttons'
  for (const action of [inspect, preview]) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'control'
    button.disabled = !asset.available
    button.addEventListener('click', () => action(asset.id))
    buttons.append(button)
  }
  row.append(checkbox, content, buttons)

  function translate(locale) {
    const text = projectLabels[locale]
    checkbox.setAttribute('aria-label', text.chooseAsset(asset.name))
    const reasons = (asset.reasons ?? []).slice(0, 3).map(reason => {
      const label = reason.label?.[locale] ?? reason.term
      const source = text.sources[reason.source]
      return source ? label + ' (' + source + ')' : label
    })
    evidence.textContent = [
      asset.classification?.description?.[locale],
      !asset.available && text.unavailable,
      asset.defoldFormat === 'conversion-required' && text.defoldConversion,
      ...reasons,
    ].filter(Boolean).join(' · ')
    buttons.children[0].textContent = text.details
    buttons.children[1].textContent = text.open
  }
  return { row, translate }
}
