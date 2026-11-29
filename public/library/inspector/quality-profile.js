import { qualityLabels } from './quality-labels.js'
import { indexLabels } from '../labels.js'

const element = id => document.getElementById('index-quality-' + id)
const path = '/api/index/quality-profiles'
function explain(check, text, numbers) {
  const value = Number.isFinite(check.actual) ? numbers.format(check.actual) : ''
  if (check.reason === 'within-budget' || check.reason === 'outside-budget') {
    const limit = check.key === 'minExtent' ? text.minimum : text.maximum
    const unit = check.key === 'maxTextureEdge' ? ' px' : ''
    return text.measured + ' ' + value + unit + '. ' + limit + ' ' + numbers.format(check.limit) + unit + '.'
  }
  if (check.reason === 'texture-size-unknown' && value) {
    return text.explanations[check.reason] + ' ' + text.largestEdge + ' ' + value + ' px.'
  }
  const explanation = text.explanations[check.reason] ?? ''
  return explanation.endsWith(': ') ? explanation + value + '.' : explanation
}

export function mountQualityProfile({ json, post, run, currentAsset }) {
  const panel = document.getElementById('index-quality')
  const select = element('profile')
  const editor = element('editor')
  const edit = element('edit')
  const reset = element('reset')
  const status = element('status')
  const report = element('report')
  let fields
  let draft
  let validation
  let language = 'ru'
  let text = qualityLabels[language]
  let numbers = new Intl.NumberFormat(language, { maximumSignificantDigits: 8 })

  function paintReport() {
    report.replaceChildren()
    status.textContent = validation ? text.summary[validation.status] : indexLabels[language].pickProfile + '.'
    if (!validation) return
    for (const check of validation.checks) {
      const item = document.createElement('li')
      const label = document.createElement('span')
      const state = document.createElement('strong')
      const reason = document.createElement('small')
      label.textContent = text.labels[check.key]
      state.textContent = text.checkStatus[check.status]
      state.dataset.result = check.status
      const evidence = check.evidence ? ' ' + check.evidence : ''
      reason.textContent = explain(check, text, numbers) + evidence
      item.append(label, state, reason)
      report.append(item)
    }
  }

  function show(record) {
    validation = record
    paintReport()
  }

  function translate(locale) {
    language = locale
    text = qualityLabels[locale]
    numbers = new Intl.NumberFormat(locale, { maximumSignificantDigits: 8 })
    for (const label of editor.querySelectorAll('[data-limit]')) label.textContent = text.labels[label.dataset.limit]
    for (const option of select.options) {
      option.textContent = option.value
        ? text.profiles[option.value] ?? option.dataset.defaultName
        : indexLabels[language].pickProfile
    }
    paintReport()
  }

  async function load() {
    if (fields) return
    const data = await json(path)
    fields = data.fields
    const controls = []
    for (const [name, field] of Object.entries(fields)) {
      const label = document.createElement('label')
      const input = document.createElement('input')
      const caption = document.createElement('span')
      caption.dataset.limit = name
      caption.textContent = text.labels[name]
      if (field.type === 'boolean') {
        input.type = 'checkbox'
        label.className = 'index-quality-flag'
        label.append(input, caption)
      } else {
        input.type = 'number'
        input.min = field.min
        input.max = field.max
        input.step = field.type === 'integer' ? '1' : 'any'
        label.append(caption, input)
      }
      input.name = name
      controls.push(label)
    }
    element('fields').replaceChildren(...controls)
    select.replaceChildren(new Option(indexLabels[language].pickProfile, ''), ...data.profiles.map(profile => {
      const option = new Option(text.profiles[profile.id] ?? profile.name, profile.id)
      option.dataset.defaultName = profile.name
      return option
    }))
  }

  function assetUrl(id) {
    return '/api/index/assets/' + id + (select.value ? '?' + new URLSearchParams({ profile: select.value }) : '')
  }

  async function evaluate() {
    const id = currentAsset()
    if (id && select.value) {
      const { validation } = await json(assetUrl(id))
      show(validation)
    } else show()
  }

  function closeEditor() {
    editor.hidden = true
    draft = undefined
    edit.setAttribute('aria-expanded', 'false')
  }

  async function save(change) {
    await json(path + '/' + draft.id, post({ revision: draft.revision, ...change }))
    closeEditor()
    await evaluate()
  }

  select.addEventListener('change', () => void run(async () => {
    closeEditor()
    show()
    await evaluate()
  }))
  edit.addEventListener('click', () => void run(async () => {
    if (!editor.hidden) return closeEditor()
    const { profiles: current } = await json(path)
    draft = current.find(profile => profile.id === select.value)
    if (!draft) return
    for (const [name, field] of Object.entries(fields)) {
      const input = editor.elements[name]
      if (field.type === 'boolean') input.checked = Boolean(draft.limits[name])
      else input.value = draft.limits[name] ?? ''
    }
    editor.hidden = false
    edit.setAttribute('aria-expanded', 'true')
    editor.elements.maxVertices.focus()
  }))
  editor.addEventListener('submit', event => {
    event.preventDefault()
    void run(() => {
      const limits = {}
      for (const [name, field] of Object.entries(fields)) {
        const input = editor.elements[name]
        if (field.type === 'boolean') {
          if (input.checked) limits[name] = true
        } else if (input.value !== '') limits[name] = input.valueAsNumber
      }
      return save({ limits })
    })
  })
  reset.addEventListener('click', () => void run(() => save({ reset: true })))
  element('cancel').addEventListener('click', closeEditor)

  return {
    assetUrl, load, show, translate,
    visible(visible) {
      panel.hidden = !visible
      if (!visible) {
        closeEditor()
        show()
      }
    },
    busy(busy) {
      select.disabled = busy || !fields
      edit.disabled = busy || !select.value
      element('save').disabled = busy || !draft
      reset.disabled = busy || !draft?.customized
      element('cancel').disabled = busy
    },
  }
}
