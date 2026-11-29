import { similarityResult } from './asset-similarity.js'
import { indexLabels } from './labels.js'

const route = '/api/index/similarity'
const pageSize = 20
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))

export function mountDuplicateGroups(panel, { json, post, openAsset, library, dialog }) {
  const $ = id => panel.querySelector('#index-duplicates-' + id)
  const mode = $('mode')
  const build = $('build')
  const status = $('status')
  const groups = $('groups')
  const prior = $('prev')
  const next = $('next')
  let selection
  let pageRevision = 0
  let producer = null
  let timer
  let coverage
  let offset = 0
  let text = indexLabels.ru
  let fileCount = new Intl.PluralRules('ru')
  let number = new Intl.NumberFormat('ru')
  let message = () => ''
  const groupLabels = new WeakMap()

  const visible = () => panel.open && dialog.open
  const params = extra => new URLSearchParams({ library: library(), mode: mode.value, limit: pageSize, ...extra })

  function paint(info = () => '') {
    message = info
    render()
  }

  function render() {
    build.hidden = mode.value === 'bytes'
    build.disabled = !producer && (!library() || !coverage || coverage.indexed === coverage.total)
    build.textContent = producer ? text.stopPreparing : text.prepareLibrary
    if (mode.value === 'bytes') {
      status.textContent = message() || (groups.childElementCount ? '' : text.noExactCopies)
      return
    }
    status.textContent = [
      coverage && text.duplicateCoverage(number.format(coverage.indexed), number.format(coverage.total)),
      coverage?.active && text.duplicateActive(number.format(coverage.active)),
      !library() && text.pickComparisonLibrary,
      !groups.childElementCount && text.noSimilar,
      message(),
    ].filter(Boolean).join(' · ')
  }

  function groupItem(group) {
    const item = document.createElement('li')
    const details = document.createElement('details')
    const summary = document.createElement('summary')
    const members = document.createElement('ul')
    const more = document.createElement('button')
    const paintLabel = () => {
      const noun = text.duplicateFiles[fileCount.select(group.count)] ?? text.duplicateFiles.other
      summary.textContent = group.sample + ' · ' + number.format(group.count) + ' ' + noun
      more.textContent = text.moreDuplicates
    }
    groupLabels.set(item, paintLabel)
    paintLabel()
    members.className = 'index-results'
    more.className = 'control'
    more.type = 'button'
    more.hidden = true
    details.append(summary, members, more)
    item.append(details)
    const scope = params({ key: group.key, kind: group.kind })
    let cursor = 0
    async function load() {
      more.disabled = true
      try {
        scope.set('offset', cursor)
        const page = await json(route + '/members?' + scope)
        const failure = members.querySelector('.notice')
        failure?.remove()
        members.append(...page.assets.map(asset => similarityResult(asset, openAsset)))
        cursor = page.nextOffset
        more.hidden = cursor === null
      } catch (error) {
        const message = members.querySelector('.notice') ?? document.createElement('li')
        message.className = 'notice'
        message.textContent = error.message
        if (!message.parentNode) members.append(message)
        more.hidden = false
      } finally {
        more.disabled = false
      }
    }
    details.addEventListener('toggle', () => {
      if (details.open && cursor === 0 && !more.disabled) void load()
    })
    more.addEventListener('click', () => void load())
    return item
  }

  async function refresh(from = 0) {
    const revision = ++pageRevision
    if (!visible()) return
    prior.disabled = next.disabled = true
    try {
      const page = await json(route + '/groups?' + params({ offset: from }))
      if (revision !== pageRevision) return
      const open = new Map([...groups.children].map(item => [item.dataset.group, item]))
      groups.replaceChildren(...page.groups.map(group => {
        const key = [library(), mode.value, group.kind, group.key, group.count, group.sample].join('\0')
        const item = open.get(key) ?? groupItem(group)
        item.dataset.group = key
        return item
      }))
      offset = from
      prior.hidden = from === 0
      next.hidden = page.nextOffset === null
      paint()
    } catch (error) {
      if (revision === pageRevision) paint(() => error.message)
    } finally {
      if (revision === pageRevision) prior.disabled = next.disabled = false
    }
  }

  async function poll() {
    clearTimeout(timer)
    timer = null
    if (!visible()) return
    const id = library()
    try {
      const previous = coverage
      const result = await json(route + '?' + params({}))
      if (!visible() || id !== library()) return
      coverage = result
      paint()
      if (previous && !coverage.active && mode.value !== 'bytes' &&
          (previous.active || previous.indexed !== coverage.indexed)) void refresh(offset)
      if (coverage.active || producer) timer = setTimeout(() => void poll(), 1000)
    } catch (error) {
      if (id === library() && visible()) paint(() => error.message)
    }
  }

  function stop() {
    producer = null
    clearTimeout(timer)
    timer = null
    pageRevision++
    paint()
  }

  function sync() {
    if (selection !== library()) {
      stop()
      selection = library()
      coverage = null
      groups.replaceChildren()
    }
    if (!visible()) return
    void refresh()
    void poll()
  }

  build.addEventListener('click', async () => {
    if (producer) {
      stop()
      void poll()
      return
    }
    const id = library()
    if (!id) return
    const current = producer = Symbol()
    let cursor = 0
    let skipped = 0
    let outcome = () => ''
    paint()
    try {
      while (producer === current && visible() && library() === id && cursor !== null) {
        const batch = await json(route + '/build', post({ libraryId: id, after: cursor }))
        if (producer !== current) return
        cursor = batch.nextCursor
        skipped += batch.skipped
        if (!timer) void poll()
        if (batch.waiting) await delay(1000)
      }
      outcome = () => skipped ? text.duplicateSkipped(number.format(skipped)) : ''
    } catch (error) {
      outcome = () => error.message
    } finally {
      if (producer === current) {
        producer = null
        paint(outcome)
        void poll()
        void refresh()
      }
    }
  })
  mode.addEventListener('change', () => { paint(); void refresh(); void poll() })
  panel.addEventListener('toggle', () => panel.open ? sync() : stop())
  $('refresh').addEventListener('click', sync)
  prior.addEventListener('click', () => void refresh(Math.max(0, offset - pageSize)))
  next.addEventListener('click', () => void refresh(offset + pageSize))
  return {
    sync, stop,
    translate(locale) {
      text = indexLabels[locale]
      fileCount = new Intl.PluralRules(locale)
      number = new Intl.NumberFormat(locale)
      render()
      for (const item of groups.children) groupLabels.get(item)?.()
    },
  }
}
