import { byteSize } from '../../shared/byte-size.js'
import { observeWorkspaceLanguage } from '../../shared/workspace-language.js'
import { projectsUrl } from '../data.js'
import { handoffLabels } from './labels.js'

export function mountProjectHandoff(panel, { json, post, run, chooseFolder }) {
  const $ = key => panel.querySelector('[data-' + key + ']')
  const form = panel.querySelector('form')
  const destination = form.elements.destination
  let context
  let plan
  let progress
  let outcome
  let locale

  function render() {
    const text = handoffLabels[locale]
    const number = new Intl.NumberFormat(locale)
    panel.lang = locale
    for (const node of panel.querySelectorAll('[data-label]')) node.textContent = text[node.dataset.label]
    $('status').textContent = progress ? text[progress] : outcome ? text.done(number.format(outcome.files.length), outcome.directory) :
      plan ? text.result(number.format(plan.ready), number.format(plan.skipped), number.format(plan.files.length), byteSize(plan.bytes, locale)) : ''
    const native = outcome?.native ?? plan?.native
    $('native').hidden = !native
    $('native').textContent = native ? [native.collection, native.objects && text.objects(number.format(native.objects.length)),
      native.target && text.target(native.target),
      text.compatibility[native.compatibility](native)].filter(Boolean).join(' · ') : ''
    $('listing').hidden = !plan
    $('publish').hidden = !plan?.ready || Boolean(outcome)
    if (plan?.native) $('publish').textContent = text.publishDefold
    $('entries').replaceChildren(...(plan?.entries ?? []).map(entry => {
      const row = document.createElement('li')
      const title = document.createElement('strong')
      const line = document.createElement('small')
      title.textContent = entry.source.name
      const object = outcome?.native?.objects.find(item => item.sourceId === entry.source.id)
      const collisionShapes = object?.collisionShapeCount ?? entry.defold?.shapes?.length ?? (entry.defold?.box ? 1 : 0)
      const optimization = entry.optimization
      const lod = optimization && text.optimization(number.format(optimization.fromLod), number.format(optimization.toLod),
        number.format(optimization.fromTriangles), number.format(optimization.triangles))
      line.textContent = [object?.prototype ?? entry.entry, text.issue[entry.issue || entry.notice], entry.path,
        lod, optimization?.path,
        object?.restoredMaterialSlots && text.restoredMaterials(object.restoredMaterialSlots),
        collisionShapes && text.collisionShapes(number.format(collisionShapes)),
        text.defoldIssue[entry.defold?.tileIssue ?? entry.defold?.boxIssue],
        ...(entry.defold?.collisionIssues ?? []).map(value => text.defoldIssue[value]),
        ...(object?.limitations ?? []).map(value => text.defoldIssue[value]),
        entry.formats?.join(', ').toUpperCase()].filter(Boolean).join(' · ')
      row.append(title, line)
      return row
    }))
  }

  function reset() {
    plan = outcome = null
    $('listing').open = false
    render()
  }

  function submit(preview) {
    if (!context || !preview && !plan?.ready) return
    void run(async () => {
      if (preview) reset()
      progress = preview ? 'checking' : 'copying'
      render()
      try {
        const action = preview ? '/handoff-plan' : '/handoff'
        const result = await json(projectsUrl + '/' + context.projectId + action +
          '?' + new URLSearchParams({ collection: context.collectionId }),
        post({ destination: destination.value.trim(), key: preview ? undefined : plan.key }))
        if (preview) {
          plan = result
          $('listing').open = true
        } else outcome = result
      } catch (error) {
        reset()
        throw error
      } finally {
        progress = null
        render()
      }
    })
  }

  $('browse').hidden = !chooseFolder
  $('browse').addEventListener('click', () => void run(async () => {
    const folder = await chooseFolder()
    if (!folder) return
    destination.value = folder
    reset()
  }))
  destination.addEventListener('input', reset)
  form.addEventListener('submit', event => {
    event.preventDefault()
    submit(true)
  })
  $('publish').addEventListener('click', () => submit(false))
  observeWorkspaceLanguage(language => {
    locale = language
    render()
  })
  return {
    select(projectId, collectionId) {
      panel.hidden = !projectId || !collectionId
      if (context?.projectId === projectId && context?.collectionId === collectionId) return
      context = panel.hidden ? null : { projectId, collectionId }
      reset()
    },
    reset,
  }
}
