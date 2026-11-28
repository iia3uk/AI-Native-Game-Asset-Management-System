import { collectionMembersUrl, projectsUrl } from './data.js'
import { mountProjectHandoff } from './handoff/index.js'

const $ = name => document.getElementById('projects-' + name)
const route = projectsUrl + '/'
const pageSize = 12
const reasonSource = { name: 'имя', path: 'папка', technical: 'классификация', metadata: 'метаданные' }
const format = new Intl.NumberFormat('ru')

function savePlan(plan) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2) + '\n'], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'project-export-' + plan.collection.id.slice(0, 8) + '-' + (plan.offset + 1) + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function mountProjectAssets({ json, post, run, update, inspect, preview }) {
  const search = $('search')
  const results = $('results')
  const selected = new Set()
  let project
  let collections
  let mode = 'recommend'
  let offset = 0
  let nextOffset = null
  let records = []
  const collectionId = () => $('collection').value
  const collection = () => collections.find(entry => entry.id === collectionId())
  const membersUrl = () => collectionMembersUrl(project.id, collectionId())
  const handoff = mountProjectHandoff($('handoff'), { json, post, run, chooseFolder: window.assetViewerDesktop?.chooseFolder })

  function bulkButtons() {
    const count = selected.size
    const options = records.filter(asset => mode === 'collections' || asset.available)
    const all = options.length > 0 && options.every(asset => selected.has(asset.id))
    $('select-all').textContent = all ? 'Снять выделение' : 'Выбрать всё на странице'
    $('select-all').disabled = !options.length || project?.archived
    $('bulk').textContent = (mode === 'collections' ? 'Убрать из коллекции' : 'Добавить в коллекцию') + (count ? ' · ' + count : '')
    $('bulk').disabled = !count || !collectionId() || project?.archived
  }

  function item(asset) {
    const row = document.createElement('li')
    const checkbox = document.createElement('input')
    const text = document.createElement('div')
    const title = document.createElement('strong')
    const path = document.createElement('small')
    const evidence = document.createElement('small')
    const buttons = document.createElement('div')
    checkbox.type = 'checkbox'
    checkbox.value = asset.id
    checkbox.setAttribute('aria-label', 'Выбрать ' + asset.name)
    checkbox.disabled = project.archived || (mode === 'recommend' && !asset.available)
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) selected.add(asset.id)
      else selected.delete(asset.id)
      bulkButtons()
    })
    title.textContent = asset.name
    path.textContent = asset.library + ' / ' + asset.path
    const details = [
      asset.classification?.description.ru,
      asset.available ? '' : 'Файл недоступен',
      asset.defoldFormat === 'conversion-required' ? 'Для Defold нужна конвертация' : '',
      ...((asset.reasons ?? []).slice(0, 3).map(reason => (reason.label?.ru ?? reason.term) + ' (' + reasonSource[reason.source] + ')')),
    ].filter(Boolean)
    evidence.textContent = details.join(' · ')
    text.append(title, path, evidence)
    buttons.className = 'projects-result-buttons'
    for (const [label, action, enabled] of [['Карточка', inspect, asset.available], ['Открыть', preview, asset.available]]) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'control'
      button.textContent = label
      button.disabled = !enabled
      button.addEventListener('click', () => void run(() => action(asset.id)))
      buttons.append(button)
    }
    row.append(checkbox, text, buttons)
    return row
  }

  function render(assets, status, from = 0, next = null) {
    records = assets
    offset = from
    nextOffset = next
    selected.clear()
    results.replaceChildren(...assets.map(item))
    $('results-status').textContent = status
    $('prev').hidden = mode !== 'collections' || offset === 0
    $('next').hidden = mode !== 'collections' || nextOffset === null
    $('plan').disabled = !assets.length
    bulkButtons()
  }

  async function recommend() {
    const params = new URLSearchParams({ q: search.elements.q.value, type: search.elements.type.value })
    const page = await json(route + project.id + '/recommend?' + params)
    const status = [
      page.assets.length ? 'Подобрано ' + format.format(page.assets.length) : 'Совпадений в заданных библиотеках и бюджете нет.',
      page.limits.maxTriangles !== undefined && 'До ' + format.format(page.limits.maxTriangles) + ' треугольников',
      page.rejected > 0 && 'Отклонено при проверке бюджета ' + format.format(page.rejected),
      page.limited && 'Уточните запрос, чтобы сузить выборку.',
    ].filter(Boolean).join(' · ')
    render(page.assets, status)
  }

  async function readMembers(from = 0) {
    const page = await json(membersUrl() + '&limit=' + pageSize + '&offset=' + from)
    if (from > 0 && !page.assets.length) return readMembers(Math.max(0, from - pageSize))
    const total = collection()?.count
    handoff.select(total ? project.id : null, collectionId())
    render(page.assets, total ? 'В коллекции ' + format.format(total) : 'Добавьте файлы из результатов подбора.', from, page.nextOffset)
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
      return
    }
    if (fresh) {
      mode = 'recommend'
      search.reset()
    }
    if (collectionsView) mode = 'collections'
    const preferred = active ?? collectionId()
    $('collection').replaceChildren(...collections.map(entry => new Option(entry.name + ' · ' + entry.count, entry.id)))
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
        render([], '')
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
    $('status').textContent = (action === 'add' ? 'Добавлено ' : 'Убрано из коллекции ') + format.format(changed)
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
    $('status').textContent = 'План страницы подготовлен · ' + format.format(plan.assets.length) + ' файлов'
  }))
  $('prev').addEventListener('click', () => void run(() => readMembers(Math.max(0, offset - pageSize))))
  $('next').addEventListener('click', () => void run(() => readMembers(nextOffset)))
  return { show }
}
