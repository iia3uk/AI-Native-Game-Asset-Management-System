import { mountProjectAssets } from './assets.js'
import { projectEditor } from './settings.js'
import { listProjects, projectsUrl as route } from './data.js'
import { mountDefoldConnection } from './defold/connection.js'

const $ = name => document.getElementById('projects-' + name)

export function mountProjects({ json, post, openAsset, openPreview }) {
  const dialog = $('dialog')
  const select = $('select')
  const form = $('form')
  const status = $('status')
  let project
  let libraries = []
  let busy = false
  const editor = projectEditor(form, () => libraries)
  const defold = mountDefoldConnection($('defold'), { form, json, post, run, project: () => project })
  const table = mountProjectAssets({ json, post, run, update,
    inspect: async id => { dialog.close(); await openAsset(id) },
    preview: async id => {
      const source = await json('/api/index/assets/' + id + '/open', post({}))
      dialog.close()
      await openPreview(source)
    },
  })

  async function run(action) {
    if (busy) return
    busy = true
    dialog.querySelector('.projects-workspace').inert = true
    $('new').disabled = select.disabled = true
    status.textContent = ''
    try {
      await action()
    } catch (error) {
      status.textContent = error.message
    } finally {
      busy = false
      dialog.querySelector('.projects-workspace').inert = false
      $('new').disabled = select.disabled = false
    }
  }

  async function projects() {
    const items = await listProjects(json, { keepGoing: () => dialog.open })
    select.replaceChildren(new Option('Новый проект', ''), ...items.map(record =>
      new Option(record.name + (record.archived ? ' · Архив' : ''), record.id)))
    return items
  }

  async function update(collectionId) {
    const result = await json(route + '/' + project.id)
    project = result.project
    await table.show(project, result.collections, collectionId)
  }

  async function show(id, { collectionId, brief } = {}) {
    select.value = id
    if (!id) {
      project = null
      editor.show(null)
      defold.reset()
      if (brief) form.elements.brief.value = brief
      $('archive').hidden = true
      await table.show(null, [])
      form.elements.name.focus()
      return
    }
    const result = await json(route + '/' + id)
    project = result.project
    editor.show(project)
    defold.reset()
    $('archive').hidden = false
    $('archive').textContent = project.archived ? 'Восстановить' : 'Архивировать'
    await table.show(project, result.collections, collectionId, { collectionsView: Boolean(collectionId) })
  }

  async function save(settings) {
    const result = await json(route + (project ? '/' + project.id : ''), post(settings))
    await projects()
    await show(result.project.id)
    status.textContent = 'Проект сохранён.'
  }

  function open(options = {}) {
    if (busy || dialog.open) return
    dialog.showModal()
    return run(async () => {
      libraries = (await json('/api/index/libraries')).libraries
      const items = await projects()
      const id = options.id ?? items.find(item => item.id === project?.id)?.id ?? items[0]?.id ?? ''
      await show(id, options)
    })
  }
  $('mode').addEventListener('click', () => void open())
  $('close').addEventListener('click', () => dialog.close())
  $('new').addEventListener('click', () => void run(() => show('')))
  select.addEventListener('change', () => void run(() => show(select.value)))
  form.addEventListener('submit', event => {
    event.preventDefault()
    void run(() => save(editor.read(project)))
  })
  $('archive').addEventListener('click', () => void run(() => save({ ...project, archived: !project.archived })))
  return { open }
}
