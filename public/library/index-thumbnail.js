import { indexLabels } from './labels.js'
import { mediaLabels } from './media-labels.js'

const $ = suffix => document.getElementById('index-thumbnail' + suffix)
const active = status => ['pending', 'running'].includes(status)

export function mountIndexThumbnail({ json, post, onStatusChange }) {
  const panel = $('')
  const image = $('-image')
  const generate = $('-generate')
  const cancel = $('-cancel')
  const cache = $('-cache')
  const usage = $('-cache-usage')
  const clear = $('-cache-clear')
  let asset
  let current
  let sequence = 0
  let timer
  let label = indexLabels.ru
  let messages = mediaLabels.ru.thumbnail
  let cacheStats
  let cacheError
  let failure
  let brokenImage = false

  const path = () => '/api/index/assets/' + asset.id + '/thumbnail'
  const cachePath = '/api/index/thumbnail-cache'
  let formatter = new Intl.NumberFormat('ru', { maximumFractionDigits: 2 })

  function paintText() {
    const status = current?.status
    const message = current?.job?.cancelRequested && active(status) ? label.thumbnailCancelling :
      failure ?? (brokenImage ? label.thumbnailUnavailable : current?.job?.error || messages[status] || '')
    if (message !== $('-status').textContent) $('-status').textContent = message
    generate.textContent = status === 'missing' ? label.createThumbnail : label.retryThumbnail
    image.alt = label.thumbnailAlt
  }

  function paintCache() {
    usage.textContent = cacheError ?? (cacheStats ? label.cacheUsage(formatter.format(cacheStats.entries),
      formatter.format(cacheStats.bytes / 1024 ** 2), formatter.format(cacheStats.limit / 1024 ** 2)) : '')
  }

  function show(preview) {
    current = preview
    failure = undefined
    brokenImage = false
    panel.hidden = !preview || preview.status === 'unsupported'
    if (preview?.url) {
      if (image.getAttribute('src') !== preview.url) image.src = preview.url
    } else image.removeAttribute('src')
    image.hidden = !preview?.url
    const status = preview?.status
    paintText()
    generate.hidden = !['missing', 'cancelled', 'failed', 'interrupted'].includes(status)
    cancel.hidden = !active(status)
    generate.disabled = false
    cancel.disabled = Boolean(preview?.job?.cancelRequested)
  }

  async function refreshCache(endpoint = cachePath, options) {
    clear.disabled = true
    try {
      cacheStats = await json(endpoint, options)
      cacheError = undefined
    } catch (error) {
      cacheError = error.message
    } finally {
      paintCache()
      clear.disabled = false
    }
  }

  async function refresh(write) {
    clearTimeout(timer)
    if (!asset || !['model', 'image'].includes(asset.kind)) return
    const request = ++sequence
    if (write) generate.disabled = cancel.disabled = true
    try {
      if (write) await write()
      if (request !== sequence) return
      const preview = await json(path())
      if (request !== sequence) return
      const previous = current?.status
      show(preview)
      if (previous !== preview.status) onStatusChange?.(preview.status)
      if (cache.open && active(previous) && !active(preview.status)) void refreshCache()
    } catch (error) {
      if (request !== sequence) return
      panel.hidden = false
      failure = error.message
      paintText()
      generate.disabled = cancel.disabled = false
    } finally {
      if (request === sequence && active(current?.status)) timer = setTimeout(() => void refresh(), 600)
    }
  }

  generate.addEventListener('click', () => {
    const job = current?.job
    void refresh(() => job && job.attempts < 3 ?
      json('/api/index/jobs/' + job.id + '/retry', post({})) : json(path(), post({})))
  })
  cancel.addEventListener('click', () => void refresh(() => json('/api/index/jobs/' + current.job.id + '/cancel', post({}))))
  image.addEventListener('error', () => {
    image.hidden = true
    brokenImage = true
    paintText()
  })
  cache.addEventListener('toggle', () => { if (cache.open) void refreshCache() })
  clear.addEventListener('click', async () => {
    await refreshCache(cachePath + '/clear', post({}))
    await refresh()
  })

  return {
    select(record) {
      if (record && record.id === asset?.id && record.hash === asset.hash) return
      ++sequence
      clearTimeout(timer)
      asset = record
      show(null)
      void refresh()
    },
    refresh,
    translate(locale) {
      label = indexLabels[locale]
      messages = mediaLabels[locale].thumbnail
      formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
      paintText()
      paintCache()
    },
  }
}
