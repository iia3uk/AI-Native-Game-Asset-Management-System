import { inspectorLabels } from './analysis-labels.js'

export function addTerms(list, terms) {
  for (const [label, value] of terms) {
    const term = document.createElement('dt')
    const description = document.createElement('dd')
    term.textContent = label
    description.textContent = value
    list.append(term, description)
  }
}

export function mountTechnicalAnalysis(panel) {
  const output = panel.querySelector('#index-analysis-status')
  const metrics = panel.querySelector('#index-metrics')
  const dependencies = panel.querySelector('#index-dependencies')
  let record
  let locale = 'ru'

  function render() {
    output.textContent = ''
    metrics.replaceChildren()
    dependencies.replaceChildren()
    if (!record) return
    const text = inspectorLabels[locale]
    const { status, issues, metrics: values, dependenciesTruncated } = record
    output.textContent = [text.analysisStatus[status], ...issues.map(issue => text.analysisIssue[issue]),
      dependenciesTruncated && text.truncated].filter(Boolean).join(' ')
    const number = new Intl.NumberFormat(locale)
    const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 })
    const valueText = value => value === null ? text.terms.unknown : typeof value === 'boolean' ?
      value ? text.terms.found : text.terms.absent : number.format(value)
    addTerms(metrics, Object.entries(text.metrics).filter(([key]) => key in values)
      .map(([key, label]) => [label, valueText(values[key])]))
    const sizeText = ({ width, height }) => number.format(width) + ' × ' + number.format(height) + ' px'
    if (values.width && values.height) addTerms(metrics, [[text.terms.imageSize, sizeText(values)]])
    if ('bounds' in values) {
      const axis = value => value.map(component => decimal.format(component)).join(' × ')
      const box = values.bounds
      const label = box?.kind === 'scene-aabb' ? text.terms.sceneBounds : text.terms.bounds
      addTerms(metrics, [[label, box ? axis(box.size) : text.terms.unknown]])
      if (box) addTerms(metrics, [[text.terms.axisBounds, '[' + axis(box.min) + '] … [' + axis(box.max) + ']']])
    }
    for (const { role, status, path, via, dimensions } of record.dependencies) {
      const item = document.createElement('li')
      const source = path ? ' — ' + path : ''
      const viaText = via ? ' ' + text.terms.via + ' ' + via : ''
      const size = dimensions ? ' · ' + sizeText(dimensions) : ''
      item.textContent = (text.dependencyRole[role] ?? role) + source + viaText +
        ' · ' + (text.dependencyStatus[status] ?? status) + size
      dependencies.append(item)
    }
  }

  return {
    show(analysis, { keepOpen = false } = {}) {
      record = analysis
      if (!keepOpen) panel.open = false
      render()
    },
    translate(language) {
      locale = language
      render()
    },
  }
}
