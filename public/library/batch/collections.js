const projectsUrl = '/api/index/projects'

export function mountBatchCollections(panel, { json, post, run, selected }) {
  const form = panel.querySelector('form')
  const { project, collection } = form.elements
  const submit = form.querySelector('button')
  const status = form.querySelector('[role="status"]')
  const empty = panel.querySelector('[data-empty-projects]')
  let projects = []
  let loading = false
  let loaded = false
  let busy = false
  let listing = 0
  let detail = 0

  function buttons() {
    project.disabled = busy || loading || project.options.length < 2
    collection.disabled = busy || collection.options.length < 2
    submit.disabled = busy || !project.value || !collection.value || !selected().length
  }

  function clearCollections() {
    detail++
    collection.replaceChildren(new Option('Выберите коллекцию', ''))
    buttons()
  }

  function update(locked = busy) {
    busy = locked
    const assets = selected()
    const allowed = projects.filter(entry => assets.length &&
      (!entry.scoped || assets.every(item => entry.libraryIds.includes(item.libraryId))))
    empty.hidden = loading || !loaded || allowed.length > 0
    const id = project.value
    project.replaceChildren(new Option('Выберите проект', ''), ...allowed.map(entry => new Option(entry.name, entry.id)))
    if (allowed.some(entry => entry.id === id)) project.value = id
    if (project.value !== id) clearCollections()
    buttons()
  }

  async function listProjects() {
    const request = ++listing
    try {
      loading = true
      empty.hidden = true
      status.textContent = 'Загружаются проекты…'
      buttons()
      let offset = 0
      const records = []
      while (offset !== null && request === listing) {
        const page = await json(projectsUrl + '?' + new URLSearchParams({ offset, limit: 100 }))
        records.push(...page.projects.filter(entry => !entry.archived))
        offset = page.nextOffset
      }
      if (request !== listing) return
      projects = records
      loading = false
      loaded = true
      update()
      status.textContent = ''
    } catch (error) {
      if (request !== listing) return
      loading = false
      loaded = false
      buttons()
      status.textContent = error.message
    }
  }

  panel.addEventListener('toggle', () => {
    if (panel.open) void listProjects()
  })
  project.addEventListener('change', async () => {
    clearCollections()
    status.textContent = ''
    if (!project.value) return
    const request = detail
    try {
      const { collections } = await json(projectsUrl + '/' + project.value)
      if (request !== detail) return
      collection.append(...collections.map(entry => new Option(entry.name, entry.id)))
      if (collections.length === 1) collection.value = collections[0].id
    } catch (error) {
      if (request === detail) status.textContent = error.message
    } finally {
      buttons()
    }
  })
  collection.addEventListener('change', buttons)
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (submit.disabled) return
    const params = new URLSearchParams({ collection: collection.value })
    const assetIds = selected().map(item => item.id)
    void run(async () => {
      try {
        const { changed } = await json(projectsUrl + '/' + project.value + '/members?' + params,
          post({ action: 'add', assetIds }))
        status.textContent = 'Добавлено файлов — ' + changed
      } catch (error) {
        status.textContent = error.message
      }
    })
  })
  return {
    update,
    reset() {
      listing++
      loading = false
      projects = []
      panel.open = false
      status.textContent = ''
      clearCollections()
      update()
    },
  }
}
