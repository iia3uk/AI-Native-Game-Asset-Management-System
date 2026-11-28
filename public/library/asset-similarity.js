const display = {
  unindexed: 'Создайте миниатюру этого ассета и подготовьте библиотеку в разделе «Дубликаты».',
  unavailable: 'Файл или его буфер недоступен.',
  unsupported: 'Для этого формата поиск похожих пока недоступен.',
  limited: 'Файл превышает допустимый размер для сравнения.',
  stale: 'Файл изменился. Пересканируйте библиотеку.',
}

export function similarityResult(asset, openAsset, label) {
  const item = document.createElement('li')
  const button = document.createElement('button')
  const details = document.createElement('small')
  button.type = 'button'
  button.className = 'control'
  button.textContent = asset.name
  details.textContent = [asset.library + ' / ' + asset.path, label].filter(Boolean).join(' · ')
  button.append(details)
  button.addEventListener('click', () => openAsset(asset.id))
  item.append(button)
  return item
}

export function mountAssetSimilarity(panel, { json, openAsset, library }) {
  const status = panel.querySelector('p')
  const results = panel.querySelector('ul')
  let asset
  let generation = 0

  async function refresh() {
    const current = ++generation
    if (!asset || panel.hidden || !panel.open) return
    status.textContent = 'Сравниваем миниатюры…'
    results.replaceChildren()
    try {
      const params = new URLSearchParams({ library: library() })
      const page = await json('/api/index/assets/' + asset.id + '/similar?' + params)
      if (current !== generation) return
      status.textContent = page.status === 'ready' ? [
        (page.matches.length ? 'Сравнено ассетов: ' : 'Похожих среди подготовленных ассетов нет. Сравнено: ') + page.compared,
        page.truncated && 'Достигнут предел сравнения.',
      ].filter(Boolean).join(' · ') : display[page.status]
      results.replaceChildren(...page.matches.map(item => similarityResult(item, openAsset,
        item.sameGeometry ? 'Совпадающая геометрия' : item.samePreview ? 'Одинаковая миниатюра' : 'Похожая миниатюра')))
    } catch (error) {
      if (current === generation) status.textContent = error.message
    }
  }

  panel.addEventListener('toggle', () => { if (panel.open) void refresh() })
  return {
    select(record) {
      if (asset?.id === record?.id && asset?.hash === record?.hash) return
      generation++
      asset = record
      panel.hidden = !record || record.missingSince || !['glb', 'vrm', 'gltf', 'obj', 'png'].includes(record.ext)
      status.textContent = ''
      results.replaceChildren()
      if (!record) panel.open = false
      else void refresh()
    },
    refresh,
  }
}
