const reasonText = {
  disabled: 'Подключите провайдера embeddings в настройках приложения.',
  invalid: 'Проверьте настройки провайдера embeddings.',
  empty: 'Сначала проиндексируйте ассеты для поиска.',
  filtered: 'В текущих фильтрах нет ассетов с embeddings.',
  dimensions: 'Модель изменила размерность. Обновите ревизию провайдера и повторите индексацию.',
  'provider-error': 'Провайдер embeddings недоступен.',
}

export function mountSemanticSearch({ panel, button, status, json, post, library, selected }) {
  let info
  let building = false
  let stopped = false
  let generation = 0
  let busy = false

  function paint(message) {
    const provider = info?.provider
    const coverage = info?.coverage
    const description = provider?.state === 'ready' ? provider.model + ' · ' + provider.host
      : reasonText[provider?.state] || 'Проверяем провайдера…'
    panel.hidden = !selected()
    button.textContent = building ? 'Остановить после текущей пачки' : 'Индексировать для поиска'
    button.disabled = building ? stopped : busy || !coverage || coverage.total === coverage.indexed
    status.textContent = [
      description,
      coverage ? 'В индексе ' + coverage.indexed + ' из ' + coverage.total :
        provider?.state === 'ready' && 'Выберите библиотеку.',
      message,
    ].filter(Boolean).join(' · ')
  }

  async function refresh(message) {
    const revision = ++generation
    info = null
    paint()
    if (!selected()) return
    try {
      const next = await json('/api/index/semantic?' + new URLSearchParams({ library: library() }))
      if (revision !== generation) return
      info = next
      paint(message)
    } catch (error) {
      if (revision === generation) paint(error.message)
    }
  }

  function consent(provider, content) {
    return !provider.remote || window.confirm('Отправить ' + content + ' провайдеру ' + provider.host +
      ' для модели «' + provider.model + '»?')
  }

  button.addEventListener('click', async () => {
    if (building) {
      stopped = true
      paint()
      return
    }
    if (!info?.coverage || !consent(info.provider, 'имена файлов, сгенерированные описания и теги библиотеки')) return
    const id = library()
    let current = info
    building = true
    stopped = false
    paint('Индексация…')
    try {
      let remaining = current.coverage.total - current.coverage.indexed
      while (!stopped && remaining > 0 && current.coverage.indexed < current.coverage.total) {
        current = await json('/api/index/semantic/build', post({
          libraryId: id, allowRemote: current.provider.remote, confirmation: current.confirmation,
          limit: Math.min(remaining, current.batchSize),
        }))
        if (selected() && id === library()) {
          info = current
          paint(stopped ? 'Остановка…' : 'Индексация…')
        }
        if (!current.written) break
        remaining -= current.written
      }
    } catch (error) {
      if (selected() && id === library()) paint(error.message)
      return
    } finally {
      building = false
      button.textContent = 'Индексировать для поиска'
      button.disabled = busy || !info?.coverage || info.coverage.total === info.coverage.indexed
    }
    if (selected() && id === library()) paint(stopped ? 'Индексация остановлена.' :
      current.coverage.indexed < current.coverage.total ? 'Доступна следующая пачка.' : 'Индексация завершена.')
  })

  return {
    refresh,
    stop() { stopped = true },
    busy(value) {
      busy = value
      if (!building) button.disabled = busy || !info?.coverage || info.coverage.total === info.coverage.indexed
    },
    async search(input) {
      if (building) throw new Error('Остановите индексацию или дождитесь её завершения.')
      if (!input.libraryId) throw new Error('Выберите библиотеку для поиска с embeddings.')
      if (!input.q.trim()) throw new Error('Введите запрос для поиска.')
      const { provider, coverage, confirmation } = await json('/api/index/semantic?' + new URLSearchParams({ library: input.libraryId }))
      const allowRemote = Boolean(provider.remote && coverage?.indexed)
      if (allowRemote && !consent(provider, 'текст запроса')) return null
      const page = await json('/api/index/semantic/search', post({ ...input, allowRemote, confirmation }))
      info = { provider: page.semantic.provider, coverage: page.semantic.coverage, batchSize: page.semantic.batchSize }
      const { used, reason, incompatible, truncated } = page.semantic
      paint(used ? [
        'Ранжирование по embeddings и тексту.',
        incompatible && reasonText.dimensions,
        truncated && 'Достигнут лимит сравнения для этого запроса.',
      ].filter(Boolean).join(' ') : (reasonText[reason] ?? '') + ' Показаны результаты локального поиска.')
      return page
    },
  }
}
