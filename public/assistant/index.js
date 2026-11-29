import { collectionMembersUrl, listProjects, projectsUrl } from '../projects/data.js'
import { bindWorkspaceLanguage } from '../shared/workspace-language.js'
import { assistantLabels } from './labels.js'
import { assetGroups } from './results.js'
import { mountVisualReviews } from './visual-reviews.js'

export function mountAssistant({ json, post, openIndex, openAsset, openPreview, openProjects }) {
  const $ = name => document.getElementById('assistant-' + name)
  const dialog = $('dialog')
  const language = $('language')
  const form = $('form')
  const { brief, project: select, useVisualReports } = form.elements
  const collection = $('collection')
  const groups = $('groups')
  const status = $('status')
  const text = () => assistantLabels[language.value]
  const number = value => new Intl.NumberFormat(language.value).format(value)
  const selected = new Set()
  const visual = mountVisualReviews($('visual-template'), json)
  let request
  let saving = false
  let count = null
  let projects = []
  let project
  let collections = []
  let plan
  let displayedPlan
  let message

  function renderMessage() {
    status.textContent = typeof message === 'string' ? message : message ? text()[message.key](number(message.count)) : ''
  }

  function updateSelection() {
    for (const check of groups.querySelectorAll('input[type="checkbox"]')) check.checked = selected.has(check.value)
    const covered = plan?.groups.filter(group => group.assets.some(asset => selected.has(asset.id))).length
    $('selection').textContent = plan ? [
      text().selected(number(selected.size)), text().selectionCoverage(number(covered), number(plan.total)),
    ].join(' · ') : ''
    $('clear').disabled = Boolean(request) || !selected.size
    $('add').disabled = Boolean(request) || !plan?.project || !selected.size || !collection.value
  }

  function controls() {
    const busy = Boolean(request)
    form.querySelector('fieldset').disabled = busy
    groups.inert = busy
    $('close').disabled = saving
    $('find').disabled = busy || !brief.value.trim() || !count
    $('top').disabled = busy || !plan?.covered
    $('use-brief').hidden = !project?.brief
    $('start').hidden = Boolean(plan)
    $('plan').hidden = !plan
    $('collection-tools').hidden = !plan?.project
    $('save-hint').hidden = !plan || Boolean(plan.project) || !plan.covered
    collection.disabled = busy || !collections.length
    $('open-collection').disabled = busy || !collection.value
    updateSelection()
  }

  function renderProjectOptions() {
    const previous = select.value
    select.replaceChildren(new Option(text().allLibraries, ''), ...projects.map(item => new Option(item.name, item.id)))
    if (projects.some(item => item.id === previous)) select.value = previous
    const preferred = collection.value
    collection.replaceChildren(...collections.map(item => new Option(item.name + ' · ' + number(item.count), item.id)))
    if (collections.some(item => item.id === preferred)) collection.value = preferred
    $('scope').textContent = [
      project?.scoped ? text().restricted(number(project.libraryIds.length)) : text().unrestricted,
      project?.maxFileMiB && text().size(number(project.maxFileMiB)),
    ].filter(Boolean).join(' · ')
  }

  function renderPlan() {
    const label = text()
    const priorScroll = plan === displayedPlan ? groups.scrollTop : 0
    const visualReview = visual.begin(plan, language.value, label)
    $('coverage').textContent = plan ? label.coverage(number(plan.covered), number(plan.total)) : ''
    groups.replaceChildren(...(plan ? assetGroups(plan, language.value, label, {
      visualReview,
      toggle(id, checked) {
        if (checked) selected.add(id)
        else selected.delete(id)
        updateSelection()
      },
      inspect(id) {
        dialog.close()
        void openAsset(id)
      },
      preview: id => void run(async signal => {
        const source = await json('/api/index/assets/' + id + '/open', { ...post({}), signal })
        dialog.close()
        await openPreview(source)
      }),
    }) : []))
    displayedPlan = plan
    groups.scrollTop = priorScroll
    controls()
  }

  function translate() {
    const label = text()
    dialog.lang = language.value
    for (const element of dialog.querySelectorAll('[data-label]')) element.textContent = label[element.dataset.label]
    brief.placeholder = label.example
    $('initial').textContent = count === 0 ? label.noLibrary : label.start
    $('connect').hidden = count !== 0
    renderProjectOptions()
    renderPlan()
    renderMessage()
  }

  function clearPlan() {
    plan = null
    selected.clear()
    message = null
    renderPlan()
    renderMessage()
  }

  async function run(action, { writing = false, progress } = {}) {
    if (request) return
    const controller = request = new AbortController()
    saving = writing
    controls()
    status.textContent = progress ? text()[progress] : ''
    try {
      await action(controller.signal)
    } catch (error) {
      if (controller.signal.aborted) return
      message = error.message
    } finally {
      if (request === controller) {
        request = null
        saving = false
        controls()
        renderMessage()
      }
    }
  }

  async function readProject(id, signal) {
    if (!id) {
      project = null
      collections = []
      return
    }
    const result = await json(projectsUrl + '/' + id, { signal })
    signal.throwIfAborted()
    project = result.project
    collections = result.collections
    if (plan?.project && (project.archived || plan.project.id !== project.id || plan.project.revision !== project.revision)) {
      clearPlan()
    }
  }

  async function open() {
    if (dialog.open) return
    dialog.showModal()
    let loaded = false
    await run(async signal => {
      const [inventory, saved] = await Promise.all([
        json('/api/index/libraries', { signal }), listProjects(json, { signal }),
      ])
      signal.throwIfAborted()
      message = null
      count = inventory.libraries.reduce((total, library) => total + library.assets, 0)
      projects = saved.filter(item => !item.archived)
      if (select.value && !projects.some(item => item.id === select.value)) clearPlan()
      await readProject(projects.some(item => item.id === select.value) ? select.value : '', signal)
      signal.throwIfAborted()
      translate()
      loaded = true
    }, { progress: 'loading' })
    if (loaded && dialog.open) brief.focus()
  }

  $('mode').addEventListener('click', open)
  $('close').addEventListener('click', () => dialog.close())
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault() })
  dialog.addEventListener('close', () => {
    if (dialog.open) return
    request?.abort()
    visual.close()
    request = null
    saving = false
  })
  brief.addEventListener('input', clearPlan)
  useVisualReports.addEventListener('change', clearPlan)
  select.addEventListener('change', () => {
    clearPlan()
    collections = []
    project = null
    renderProjectOptions()
    void run(async signal => {
      await readProject(select.value, signal)
      renderProjectOptions()
    }, { progress: 'loading' })
  })
  $('use-brief').addEventListener('click', () => {
    brief.value = project.brief
    clearPlan()
    brief.focus()
  })
  $('new').addEventListener('click', () => {
    dialog.close()
    void openProjects({ id: '', brief: brief.value.trim() })
  })
  $('connect').addEventListener('click', () => {
    dialog.close()
    void openIndex({ section: 'connect' })
  })

  form.addEventListener('submit', event => {
    event.preventDefault()
    if ($('find').disabled) return
    void run(async signal => {
      const result = await json('/api/index/assistant', {
        ...post({ brief: brief.value, projectId: select.value || null, useVisualReports: useVisualReports.checked }), signal,
      })
      signal.throwIfAborted()
      message = null
      plan = result
      selected.clear()
      renderPlan()
    }, { progress: 'searching' })
  })
  $('top').addEventListener('click', () => {
    for (const group of plan.groups) if (group.assets.length) selected.add(group.assets[0].id)
    updateSelection()
  })
  $('clear').addEventListener('click', () => {
    selected.clear()
    updateSelection()
  })
  collection.addEventListener('change', updateSelection)
  $('open-collection').addEventListener('click', () => {
    dialog.close()
    void openProjects({ id: plan.project.id, collectionId: collection.value })
  })
  $('add').addEventListener('click', () => {
    const projectId = plan.project.id
    const collectionId = collection.value
    void run(async signal => {
      const result = await json(collectionMembersUrl(projectId, collectionId),
        { ...post({ action: 'add', assetIds: [...selected] }), signal })
      message = { key: 'saved', count: result.changed }
      const updated = await json(projectsUrl + '/' + projectId, { signal }).catch(() => null)
      if (updated && !signal.aborted) {
        collections = updated.collections
        renderProjectOptions()
      }
    }, { writing: true, progress: 'saving' })
  })
  bindWorkspaceLanguage(language, translate)
  return { open }
}
