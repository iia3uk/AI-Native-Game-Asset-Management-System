import { collectionMembersUrl, listProjects, projectsUrl } from '../../projects/data.js'
import { projectError } from '../../projects/errors.js'

export function mountBatchCollections(panel, { json, post, run, selected, labels, locale }) {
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
  let message = () => ''

  function show(render) {
    message = render
    status.textContent = message()
  }

  function buttons() {
    project.disabled = busy || loading || project.options.length < 2
    collection.disabled = busy || collection.options.length < 2
    submit.disabled = busy || !project.value || !collection.value || !selected().length
  }

  function clearCollections() {
    detail++
    collection.replaceChildren(new Option(labels().pickCollection, ''))
    buttons()
  }

  function update(locked = busy) {
    busy = locked
    const assets = selected()
    const allowed = projects.filter(entry => assets.length &&
      (!entry.scoped || assets.every(item => entry.libraryIds.includes(item.libraryId))))
    empty.hidden = loading || !loaded || allowed.length > 0
    const id = project.value
    project.replaceChildren(new Option(labels().pickProject, ''), ...allowed.map(entry => new Option(entry.name, entry.id)))
    if (allowed.some(entry => entry.id === id)) project.value = id
    if (project.value !== id) clearCollections()
    buttons()
  }

  async function refreshProjects() {
    const request = ++listing
    try {
      loading = true
      empty.hidden = true
      show(() => labels().loadingProjects)
      buttons()
      const records = await listProjects(json, { keepGoing: () => request === listing })
      if (request !== listing) return
      projects = records.filter(entry => !entry.archived)
      loading = false
      loaded = true
      update()
      show(() => '')
    } catch (error) {
      if (request !== listing) return
      loading = false
      loaded = false
      buttons()
      show(() => projectError(error, locale()))
    }
  }

  panel.addEventListener('toggle', () => {
    if (panel.open) void refreshProjects()
  })
  project.addEventListener('change', async () => {
    clearCollections()
    show(() => '')
    if (!project.value) return
    const request = detail
    try {
      const { collections } = await json(projectsUrl + '/' + project.value)
      if (request !== detail) return
      collection.append(...collections.map(entry => new Option(entry.name, entry.id)))
      if (collections.length === 1) collection.value = collections[0].id
    } catch (error) {
      if (request === detail) show(() => projectError(error, locale()))
    } finally {
      buttons()
    }
  })
  collection.addEventListener('change', buttons)
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (submit.disabled) return
    const url = collectionMembersUrl(project.value, collection.value)
    const assetIds = selected().map(item => item.id)
    void run(async () => {
      try {
        const { changed } = await json(url, post({ action: 'add', assetIds }))
        show(() => labels().batchAdded(changed))
      } catch (error) {
        show(() => projectError(error, locale()))
      }
    })
  })
  return {
    update,
    translate() {
      if (collection.options[0]) collection.options[0].textContent = labels().pickCollection
      status.textContent = message()
    },
    reset() {
      listing++
      loading = false
      projects = []
      panel.open = false
      show(() => '')
      clearCollections()
      update()
    },
  }
}
