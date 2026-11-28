import { node, renderGraph } from './graph.js'
import { relationLabels } from './labels.js'
import { bindWorkspaceLanguage } from '../../shared/workspace-language.js'

export function mountAssetRelations(panel, { json, openAsset }) {
  const summary = panel.querySelector('summary')
  const status = panel.querySelector('[role="status"]')
  const graph = panel.querySelector('[data-graph]')
  const notes = panel.querySelector('[data-notes]')
  const documentBox = panel.querySelector('[data-document]')
  const documentText = documentBox.querySelector('pre')
  const documentName = documentBox.querySelector('strong')
  const closeDocument = documentBox.querySelector('button')
  const back = panel.querySelector('[data-back]')
  const language = panel.querySelector('select')
  const text = () => relationLabels[language.value]
  const history = []
  let selected
  let pending
  let group
  let groupRequest
  let documentRequest
  let documentButton

  function resetDocument() {
    documentRequest?.abort()
    documentBox.hidden = true
    documentText.textContent = ''
    documentName.textContent = ''
  }

  function reset() {
    groupRequest?.abort()
    resetDocument()
    group = null
    graph.replaceChildren()
    graph.hidden = notes.hidden = true
    notes.replaceChildren()
    status.textContent = ''
  }

  function renderLabels() {
    const labels = text()
    panel.lang = language.value
    summary.textContent = labels.title + (group?.members.length ? ' · ' + group.members.length : '')
    language.setAttribute('aria-label', labels.language)
    closeDocument.textContent = labels.close
    const previous = history.at(-1)
    back.hidden = !previous
    back.textContent = previous ? labels.back + ' ' + previous.name : ''
  }

  async function navigate(id, backwards = false) {
    if (!selected || selected.id === id || pending) return
    pending = { id, backwards, source: selected }
    back.disabled = true
    try {
      await openAsset(id)
    } finally {
      pending = null
      back.disabled = false
    }
  }

  async function openDocument(key) {
    resetDocument()
    documentButton = document.activeElement
    const controller = documentRequest = new AbortController()
    const url = '/api/index/assets/' + selected.id + '/related-document?' + new URLSearchParams({ path: key })
    status.textContent = text().reading
    try {
      const result = await json(url, { signal: controller.signal })
      if (controller.signal.aborted) return
      renderStatus()
      documentName.textContent = result.name
      documentText.textContent = JSON.stringify(result.data, null, 2)
      documentBox.hidden = false
      documentText.focus()
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.message
    }
  }

  function renderStatus() {
    const labels = text()
    status.textContent = [
      !group.members.length && !group.embedded.length && !group.issues.length && labels.empty,
      ['unavailable', 'report-unavailable'].includes(group.packageStatus) && labels.reportUnavailable,
      group.truncated && labels.incomplete,
    ].filter(Boolean).join(' ')
  }

  function render() {
    renderLabels()
    if (!group) return
    const labels = text()
    graph.hidden = !group.members.length
    if (!graph.hidden) renderGraph(graph, group, labels, { openAsset: id => void navigate(id), openDocument })
    const list = (caption, entries) => {
      const items = node('ul')
      items.append(...entries.map(value => node('li', value)))
      return [node('strong', caption), items]
    }
    const roleName = role => labels.roles[role] ?? labels.roles.dependency
    const embedded = group.embedded.map(({ role, count }) => roleName(role) + ' · ' + count)
    const issues = group.issues.map(({ role, status, count, lods }) => [
      roleName(role), labels.states[status] ?? labels.states.unavailable,
      lods ? 'LOD ' + lods.join(', ') : count,
    ].join(' · '))
    notes.replaceChildren(...(embedded.length ? list(labels.embedded, embedded) : []),
      ...(issues.length ? list(labels.issues, issues) : []))
    notes.hidden = !embedded.length && !issues.length
    renderStatus()
  }

  async function load() {
    reset()
    renderLabels()
    if (!selected || !panel.open) return
    const controller = groupRequest = new AbortController()
    status.textContent = text().loading
    try {
      const result = await json('/api/index/assets/' + selected.id + '/related', { signal: controller.signal })
      if (controller.signal.aborted) return
      group = result
      render()
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.message
    }
  }

  panel.addEventListener('toggle', () => void load())
  closeDocument.addEventListener('click', () => {
    resetDocument()
    const target = documentButton?.isConnected ? documentButton : summary
    target.focus()
  })
  back.addEventListener('click', () => {
    const destination = history.at(-1)
    if (destination) void navigate(destination.id, true)
  })
  bindWorkspaceLanguage(language, render)
  return {
    select(record) {
      if (record?.id === selected?.id) return
      const fromGraph = record && pending?.id === record.id
      if (!fromGraph) history.length = 0
      else if (pending.backwards) history.pop()
      else {
        history.push(pending.source)
        if (history.length > 16) history.shift()
      }
      selected = record && { id: record.id, name: record.name }
      panel.hidden = !record
      if (fromGraph) {
        void load()
        summary.focus({ preventScroll: true })
      } else {
        reset()
        renderLabels()
        panel.open = false
      }
    },
    refresh() { if (panel.open) void load() },
  }
}
