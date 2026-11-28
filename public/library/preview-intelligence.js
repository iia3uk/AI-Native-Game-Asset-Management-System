const messages = {
  stale: 'Файл изменился. Пересканируйте библиотеку.',
  unavailable: 'Файл или его буфер недоступен.',
  limited: 'Размер файла превышает предел для миниатюры.',
  unsupported: 'Для формата недоступна миниатюра.',
  disabled: 'Провайдер AI-анализа выключен. Подключите его в настройках приложения.',
  invalid: 'Проверьте настройки провайдера AI-анализа.',
  pending: 'Миниатюра в очереди.',
  running: 'Создаём миниатюру…',
  failed: 'Не удалось подготовить миниатюру.',
  missing: 'Для анализа нужна проверенная миниатюра.',
}

export function mountPreviewIntelligence(panel, { json, post, onQueued }) {
  const language = panel.querySelector('select')
  const action = panel.querySelector('button')
  const status = panel.querySelector('[role=status]')
  const report = panel.querySelector('#index-vision-report')
  const summary = report.querySelector('[data-summary]')
  const tags = report.querySelector('[data-tags]')
  const suggestions = report.querySelector('[data-suggestions]')
  const provenance = report.querySelector('[data-provenance]')
  let asset
  let data
  let timer
  let generation = 0
  let running = false
  const path = () => '/api/index/assets/' + asset.id
  const polling = () => ['pending', 'running'].includes(data?.preview)

  function render() {
    const result = data?.report
    report.hidden = !result
    summary.textContent = result?.summary ?? ''
    tags.textContent = result?.tags.join(' · ') ?? ''
    suggestions.replaceChildren(...(result?.suggestions ?? []).map(text => {
      const item = document.createElement('li')
      item.textContent = text
      return item
    }))
    provenance.textContent = result ? [result.model, result.host, new Date(result.analyzedAt).toLocaleString()].join(' · ') : ''
    action.hidden = data?.status !== 'ready' || data.provider.state !== 'ready' || polling()
    action.disabled = running
    language.disabled = running
    action.textContent = data?.preview !== 'available' ? 'Подготовить миниатюру' :
      result ? 'Повторить анализ' : 'Анализировать'
    status.textContent = (data?.status !== 'ready' ? messages[data?.status] :
      messages[data.provider.state] ?? messages[data.preview]) ?? ''
  }

  async function refresh() {
    clearTimeout(timer)
    if (!asset || panel.hidden || !panel.open || running) return
    const revision = ++generation
    try {
      const state = await json(path() + '/vision?language=' + language.value)
      if (revision !== generation) return
      data = state
      render()
      if (polling()) timer = setTimeout(refresh, 1_000)
    } catch (error) {
      if (revision !== generation) return
      data = undefined
      render()
      status.textContent = error.message
    }
  }

  action.addEventListener('click', async () => {
    if (!asset || running || action.hidden) return
    const prepare = data.preview !== 'available'
    if (!prepare && data.provider.remote && !window.confirm(
      'Отправить миниатюру 160 × 160 на ' + data.provider.host + ' для анализа моделью ' + data.provider.model + '?')) return
    const revision = ++generation
    running = true
    render()
    status.textContent = prepare ? 'Ставим миниатюру в очередь…' : 'Анализируем миниатюру…'
    try {
      if (prepare) {
        await json(path() + '/thumbnail?verified=1', post({}))
        if (revision === generation) void onQueued()
      } else {
        const result = await json(path() + '/vision', post({ language: language.value, refresh: Boolean(data.report),
          allowRemote: data.provider.remote, confirmation: data.confirmation }))
        if (revision === generation) data = { ...data, report: result.report }
      }
      if (revision === generation) render()
      running = false
      await refresh()
    } catch (error) {
      running = false
      if (revision === generation) {
        render()
        status.textContent = error.message
      } else {
        await refresh()
      }
    }
  })
  language.addEventListener('change', () => { data = undefined; render(); void refresh() })
  panel.addEventListener('toggle', () => {
    if (panel.open) void refresh()
    else { clearTimeout(timer); generation++ }
  })
  return {
    select(record) {
      if (asset?.id === record?.id && asset?.hash === record?.hash) return
      generation++
      asset = record
      data = undefined
      panel.hidden = !record || record.missingSince || !['glb', 'vrm', 'gltf', 'obj', 'png'].includes(record.ext)
      if (panel.hidden) panel.open = false
      render()
      void refresh()
    },
    refresh,
  }
}
