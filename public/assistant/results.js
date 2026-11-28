import { byteSize } from '../shared/byte-size.js'

function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}

export function assetGroups(plan, locale, labels, { toggle, inspect, preview }) {
  const count = value => new Intl.NumberFormat(locale).format(value)
  function item(asset) {
    const row = element('li', '', 'assistant-match')
    const check = element('input')
    check.type = 'checkbox'
    check.value = asset.id
    check.setAttribute('aria-label', labels.pick + ' ' + asset.name)
    check.addEventListener('change', () => toggle(asset.id, check.checked))
    const name = element('strong', asset.name)
    const meta = element('small', asset.library + ' / ' + asset.path + ' · ' + byteSize(asset.size, locale))
    const details = [
      asset.classification?.description[locale],
      ...asset.reasons.slice(0, 3).map(reason => (reason.label?.[locale] ?? reason.term) + ' (' + labels.sources[reason.source] + ')'),
      asset.checks.length && labels.checked(count(asset.checks.length)),
    ].filter(Boolean)
    const body = element('div')
    body.append(name, meta)
    if (details.length) body.append(element('small', details.join(' · '), 'assistant-evidence'))
    const actions = element('div', '', 'assistant-actions')
    for (const [title, action] of [[labels.card, inspect], [labels.preview, preview]]) {
      const button = element('button', title, 'control')
      button.type = 'button'
      button.setAttribute('aria-label', title + ' ' + asset.name)
      button.addEventListener('click', () => action(asset.id))
      actions.append(button)
    }
    row.append(check, body, actions)
    return row
  }
  return plan.groups.map(group => {
    const section = element('li', '', 'assistant-group')
    const heading = element('h3', group.query)
    const includesModels = !group.types.length || group.types.includes('model')
    const meta = [
      group.assets.length && labels.matches(count(group.assets.length)),
      includesModels && group.limits.maxTriangles !== undefined && labels.triangles(count(group.limits.maxTriangles)),
      group.rejected > 0 && labels.rejected(count(group.rejected)),
      group.limited && labels.limited,
    ].filter(Boolean)
    section.append(heading)
    if (meta.length) section.append(element('p', meta.join(' · '), 'notice'))
    if (group.assets.length) {
      const rows = element('ul', '', 'assistant-matches')
      rows.append(...group.assets.map(item))
      section.append(rows)
    } else {
      section.append(element('p', labels.noMatch, 'assistant-no-match'))
    }
    return section
  })
}
