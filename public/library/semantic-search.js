import { semanticLabels } from './semantic-labels.js'

export function mountSemanticSearch({ panel, button, status, json, post, library, selected }) {
  let info
  let building = false
  let stopped = false
  let generation = 0
  let busy = false
  let text = semanticLabels.ru
  let renderMessage = () => ''
  let number = new Intl.NumberFormat('ru')

  function paint(message = () => '') {
    renderMessage = message
    render()
  }

  function render() {
    const provider = info?.provider
    const coverage = info?.coverage
    const description = provider?.state === 'ready' ? provider.model + ' · ' + provider.host
      : text.reasons[provider?.state] || text.checking
    panel.hidden = !selected()
    button.textContent = building ? text.stop : text.index
    button.disabled = building ? stopped : busy || !coverage || coverage.total === coverage.indexed
    status.textContent = [
      description,
      coverage ? text.coverage(number.format(coverage.indexed), number.format(coverage.total)) :
        provider?.state === 'ready' && text.pickLibrary,
      renderMessage(),
    ].filter(Boolean).join(' · ')
  }

  async function refresh() {
    const revision = ++generation
    info = null
    paint()
    if (!selected()) return
    try {
      const next = await json('/api/index/semantic?' + new URLSearchParams({ library: library() }))
      if (revision !== generation) return
      info = next
      paint(() => text.searchPrompt)
    } catch (error) {
      if (revision === generation) paint(() => error.message)
    }
  }

  function consent(provider, content) {
    return !provider.remote || window.confirm(text.confirm(content, provider.host, provider.model))
  }

  button.addEventListener('click', async () => {
    if (building) {
      stopped = true
      paint(() => text.stopping)
      return
    }
    if (!info?.coverage || !consent(info.provider, text.data)) return
    const id = library()
    let current = info
    building = true
    stopped = false
    paint(() => text.indexing)
    try {
      let remaining = current.coverage.total - current.coverage.indexed
      while (!stopped && remaining > 0 && current.coverage.indexed < current.coverage.total) {
        current = await json('/api/index/semantic/build', post({
          libraryId: id, allowRemote: current.provider.remote, confirmation: current.confirmation,
          limit: Math.min(remaining, current.batchSize),
        }))
        if (selected() && id === library()) {
          info = current
          paint(() => stopped ? text.stopping : text.indexing)
        }
        if (!current.written) break
        remaining -= current.written
      }
    } catch (error) {
      if (selected() && id === library()) paint(() => error.message)
      return
    } finally {
      building = false
      button.textContent = text.index
      button.disabled = busy || !info?.coverage || info.coverage.total === info.coverage.indexed
    }
    if (selected() && id === library()) {
      const outcome = stopped ? 'stopped' : current.coverage.indexed < current.coverage.total ? 'next' : 'done'
      paint(() => text[outcome])
    }
  })

  return {
    refresh,
    translate(locale) {
      text = semanticLabels[locale]
      number = new Intl.NumberFormat(locale)
      render()
    },
    stop() { stopped = true },
    busy(value) {
      busy = value
      if (!building) button.disabled = busy || !info?.coverage || info.coverage.total === info.coverage.indexed
    },
    async search(input) {
      if (building) throw new Error(text.building)
      if (!input.libraryId) throw new Error(text.needLibrary)
      if (!input.q.trim()) throw new Error(text.needQuery)
      const { provider, coverage, confirmation } = await json('/api/index/semantic?' + new URLSearchParams({ library: input.libraryId }))
      const allowRemote = Boolean(provider.remote && coverage?.indexed)
      if (allowRemote && !consent(provider, text.query)) return null
      const page = await json('/api/index/semantic/search', post({ ...input, allowRemote, confirmation }))
      info = { provider: page.semantic.provider, coverage: page.semantic.coverage, batchSize: page.semantic.batchSize }
      const { used, reason, incompatible, truncated } = page.semantic
      paint(() => (used ? [text.ranked, incompatible && text.reasons.dimensions, truncated && text.compareLimit] :
        [text.reasons[reason], text.fallback]).filter(Boolean).join(' '))
      return page
    },
  }
}
