import { indexLabels } from './labels.js'
import { mediaLabels } from './media-labels.js'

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
  let label = indexLabels.ru
  let display = mediaLabels.ru.similarity
  let number = new Intl.NumberFormat('ru')
  let page
  let errorMessage
  let loading = false

  const matchLabel = item => item.sameGeometry ? label.duplicateGeometry :
    item.samePreview ? label.duplicateVisual : label.similarPreview

  function paint() {
    if (errorMessage) status.textContent = errorMessage
    else if (loading) status.textContent = label.similarComparing
    else if (page?.status === 'ready') {
      const count = number.format(page.compared)
      status.textContent = [
        page.matches.length ? label.similarCompared(count) : label.similarNone(count),
        page.truncated && label.similarLimit,
      ].filter(Boolean).join(' · ')
    } else status.textContent = display[page?.status] ?? ''
  }

  async function refresh() {
    const current = ++generation
    if (!asset || panel.hidden || !panel.open) return
    loading = true
    page = undefined
    errorMessage = undefined
    paint()
    results.replaceChildren()
    try {
      const params = new URLSearchParams({ library: library() })
      const reply = await json('/api/index/assets/' + asset.id + '/similar?' + params)
      if (current !== generation) return
      page = reply
      results.replaceChildren(...page.matches.map(item => similarityResult(item, openAsset, matchLabel(item))))
    } catch (error) {
      if (current === generation) errorMessage = error.message
    } finally {
      if (current === generation) {
        loading = false
        paint()
      }
    }
  }

  panel.addEventListener('toggle', () => { if (panel.open) void refresh() })
  return {
    select(record) {
      if (asset?.id === record?.id && asset?.hash === record?.hash) return
      generation++
      asset = record
      panel.hidden = !record || record.missingSince || !['glb', 'vrm', 'gltf', 'obj', 'png'].includes(record.ext)
      page = errorMessage = undefined
      loading = false
      paint()
      results.replaceChildren()
      if (!record) panel.open = false
      else void refresh()
    },
    refresh,
    translate(locale) {
      label = indexLabels[locale]
      display = mediaLabels[locale].similarity
      number = new Intl.NumberFormat(locale)
      paint()
      for (const [index, item] of (page?.matches ?? []).entries()) {
        results.children[index].querySelector('small').textContent =
          item.library + ' / ' + item.path + ' · ' + matchLabel(item)
      }
    },
  }
}
