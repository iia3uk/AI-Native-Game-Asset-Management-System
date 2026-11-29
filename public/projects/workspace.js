import { mountProjectAssets } from './assets.js'
import { projectEditor } from './settings.js'
import { listProjects, projectsUrl as route } from './data.js'
import { mountDefoldConnection } from './defold/connection.js'
import { bindWorkspaceLanguage } from '../shared/workspace-language.js'
import { projectLabels } from './labels.js'
import { projectError } from './errors.js'

const $ = name => document.getElementById('projects-' + name)

export function mountProjects({ json, post, openAsset, openPreview }) {
  const dialog = $('dialog')
  const select = $('select')
  const form = $('form')
  const status = $('status')
  const language = $('language')
  const locale = () => language.value
  const text = () => projectLabels[locale()]
  const number = value => new Intl.NumberFormat(locale()).format(value)
  let project
  let libraries = []
  let records = []
  let busy = false
  let message = () => ''
  const editor = projectEditor(form, () => libraries, text, number)
  const defold = mountDefoldConnection($('defold'), { form, json, post, run, project: () => project, text, number })
  const table = mountProjectAssets({ json, post, run, update, language: locale, notify,
    inspect: async id => { dialog.close(); await openAsset(id) },
    preview: async id => {
      const source = await json('/api/index/assets/' + id + '/open', post({}))
      dialog.close()
      await openPreview(source)
    },
  })

  function notify(key, value) {
    message = () => value === undefined ? text()[key] : text()[key](number(value))
    status.textContent = message()
  }

  function renderOptions() {
    if (select.options.length) select.options[0].textContent = text().newProject
    records.forEach((record, i) => {
      select.options[i + 1].textContent = record.name + (record.archived ? ' · ' + text().archived : '')
    })
  }

  function translate() {
    const labels = text()
    dialog.lang = locale()
    for (const node of dialog.querySelectorAll('[data-project-label]')) node.textContent = labels[node.dataset.projectLabel]
    for (const node of dialog.querySelectorAll('[data-project-placeholder]')) node.placeholder = labels[node.dataset.projectPlaceholder]
    for (const node of dialog.querySelectorAll('[data-project-aria]')) node.setAttribute('aria-label', labels[node.dataset.projectAria])
    renderOptions()
    $('archive').textContent = project?.archived ? labels.restore : labels.archive
    status.textContent = message()
    editor.translate()
    defold.translate()
    table.translate()
  }

  async function run(action) {
    if (busy) return
    busy = true
    dialog.querySelector('.projects-workspace').inert = true
    $('new').disabled = select.disabled = true
    message = () => ''
    status.textContent = message()
    try {
      await action()
    } catch (error) {
      message = () => projectError(error, locale())
      status.textContent = message()
    } finally {
      busy = false
      dialog.querySelector('.projects-workspace').inert = false
      $('new').disabled = select.disabled = false
    }
  }

  async function projects() {
    records = await listProjects(json, { keepGoing: () => dialog.open })
    select.replaceChildren(new Option('', ''), ...records.map(record => new Option(record.name, record.id)))
    renderOptions()
    return records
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
    $('archive').textContent = project.archived ? text().restore : text().archive
    await table.show(project, result.collections, collectionId, { collectionsView: Boolean(collectionId) })
  }

  async function save(settings) {
    const result = await json(route + (project ? '/' + project.id : ''), post({ ...settings, language: locale() }))
    await projects()
    await show(result.project.id)
    notify('saved')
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
  bindWorkspaceLanguage(language, translate)
  return { open }
}
