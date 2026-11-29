import { collectionMembersUrl, projectsUrl } from './data.js'
import { mountProjectHandoff } from './handoff/index.js'
import { projectAssetRow } from './asset-row.js'
import { projectLabels } from './labels.js'

const $ = name => document.getElementById('projects-' + name)
const route = projectsUrl + '/'
const pageSize = 12

function savePlan(plan) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2) + '\n'], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'project-export-' + plan.collection.id.slice(0, 8) + '-' + (plan.offset + 1) + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function mountProjectAssets({ json, post, run, update, inspect, preview, language, notify }) {
  const search = $('search')
  const results = $('results')
  const selected = new Set()
  let project
  let collections = []
  let mode = 'recommend'
  let offset = 0
  let nextOffset = null
  let records = []
  let rows = []
  let summary = () => ''
  const text = () => projectLabels[language()]
  const number = value => new Intl.NumberFormat(language()).format(value)
  const collectionId = () => $('collection').value
  const collection = () => collections.find(entry => entry.id === collectionId())
  const membersUrl = () => collectionMembersUrl(project.id, collectionId())
  const handoff = mountProjectHandoff($('handoff'), { json, post, run, chooseFolder: window.assetViewerDesktop?.chooseFolder })

  function bulkButtons() {
    const count = selected.size
    const options = records.filter(asset => mode === 'collections' || asset.available)
    const all = options.length > 0 && options.every(asset => selected.has(asset.id))
    $('select-all').textContent = all ? text().clearSelection : text().selectAll
    $('select-all').disabled = !options.length || project?.archived
    $('bulk').textContent = (mode === 'collections' ? text().remove : text().add) + (count ? ' · ' + number(count) : '')
    $('bulk').disabled = !count || !collectionId() || project?.archived
  }

  function select(id, checked) {
    if (checked) selected.add(id)
    else selected.delete(id)
    bulkButtons()
  }

  function translate() {
    for (const row of rows) row.translate(language())
    const options = $('collection').options
    for (let i = 0; i < collections.length && i < options.length; i++) {
      options[i].textContent = collections[i].name + ' · ' + number(collections[i].count)
    }
    $('results-status').textContent = summary(text())
    bulkButtons()
  }

  function render(assets, describe = () => '', from = 0, next = null) {
    records = assets
    offset = from
    nextOffset = next
    summary = describe
    selected.clear()
    rows = assets.map(asset => projectAssetRow(asset, {
      enabled: !project.archived && (mode === 'collections' || asset.available), select,
      inspect: id => void run(() => inspect(id)), preview: id => void run(() => preview(id)),
    }))
    results.replaceChildren(...rows.map(item => item.row))
    $('prev').hidden = mode !== 'collections' || offset === 0
    $('next').hidden = mode !== 'collections' || nextOffset === null
    $('plan').disabled = !assets.length
    translate()
  }

  async function recommend() {
    const params = new URLSearchParams({ q: search.elements.q.value, type: search.elements.type.value })
    const page = await json(route + project.id + '/recommend?' + params)
    render(page.assets, label => [
      page.assets.length ? label.matches(number(page.assets.length)) : label.noMatches,
      page.limits.maxTriangles !== undefined && label.triangleLimit(number(page.limits.maxTriangles)),
      page.rejected > 0 && label.rejected(number(page.rejected)),
      page.limited && label.refine,
    ].filter(Boolean).join(' · '))
  }

  async function readMembers(from = 0) {
    const page = await json(membersUrl() + '&limit=' + pageSize + '&offset=' + from)
    if (from > 0 && !page.assets.length) return readMembers(Math.max(0, from - pageSize))
    const total = collection()?.count
    handoff.select(total ? project.id : null, collectionId())
    render(page.assets, label => total ? label.members(number(total)) : label.noMembers, from, page.nextOffset)
  }

  function paintMode() {
    const comparing = mode === 'recommend'
    $('recommend-tab').setAttribute('aria-pressed', String(comparing))
    $('collections-tab').setAttribute('aria-pressed', String(!comparing))
    search.hidden = !comparing
    $('collection-form').hidden = comparing || project?.archived
    $('plan').hidden = comparing
    if (comparing) handoff.select(null, null)
  }

  async function show(record, available, active, { collectionsView = false } = {}) {
    $('catalog').hidden = !record
    const fresh = record?.id !== project?.id
    project = record
    collections = available
    handoff.reset()
    if (!project) {
      handoff.select(null, null)
      $('collection').replaceChildren()
      render([])
      return
    }
    if (fresh) {
      mode = 'recommend'
      search.reset()
    }
    if (collectionsView) mode = 'collections'
    const preferred = active ?? collectionId()
    $('collection').replaceChildren(...collections.map(entry => new Option(entry.name + ' · ' + number(entry.count), entry.id)))
    if (collections.some(entry => entry.id === preferred)) $('collection').value = preferred
    paintMode()
    if (mode === 'recommend') return recommend()
    return readMembers()
  }

  search.addEventListener('submit', event => { event.preventDefault(); void run(recommend) })
  for (const view of ['recommend', 'collections']) {
    $(view + '-tab').addEventListener('click', () => {
      if (view === mode) return
      void run(async () => {
        mode = view
        paintMode()
        render([])
        await (mode === 'recommend' ? recommend() : readMembers())
      })
    })
  }
  $('collection').addEventListener('change', () => {
    if (mode === 'collections') void run(() => readMembers())
  })
  $('select-all').addEventListener('click', () => {
    const boxes = [...results.querySelectorAll('input:enabled')]
    const checked = !boxes.every(box => box.checked)
    selected.clear()
    for (const box of boxes) {
      box.checked = checked
      if (checked) selected.add(box.value)
    }
    bulkButtons()
  })
  $('bulk').addEventListener('click', () => void run(async () => {
    const action = mode === 'collections' ? 'remove' : 'add'
    const { changed } = await json(membersUrl(), post({ action, assetIds: [...selected] }))
    await update(collectionId())
    notify(action === 'add' ? 'added' : 'removed', changed)
  }))
  $('collection-form').addEventListener('submit', event => {
    event.preventDefault()
    void run(async () => {
      const { collection } = await json(route + project.id + '/collections', post({ name: event.target.elements.name.value }))
      event.target.reset()
      await update(collection.id)
    })
  })
  $('plan').addEventListener('click', () => void run(async () => {
    const params = new URLSearchParams({ collection: collectionId(), limit: pageSize, offset })
    const plan = await json(route + project.id + '/export-plan?' + params)
    savePlan(plan)
    notify('planReady', plan.assets.length)
  }))
  $('prev').addEventListener('click', () => void run(() => readMembers(Math.max(0, offset - pageSize))))
  $('next').addEventListener('click', () => void run(() => readMembers(nextOffset)))
  return { show, translate }
}
