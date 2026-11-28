export function mountProviderSettings(form, { json, post, text }) {
  const status = form.querySelector('[role=status]')
  const save = form.querySelector('[type=submit]')
  const reload = form.querySelector('[data-action=reload]')
  const fields = [...form.querySelectorAll('[data-provider]')]
  const endpoint = '/api/index/settings'
  let settings
  let busy = false

  function toggle(field) {
    const inputs = field.querySelector('[data-configuration]')
    const enabled = field.querySelector('[type=checkbox]').checked
    inputs.hidden = !enabled
    for (const input of inputs.querySelectorAll('input')) input.disabled = !enabled
  }

  function populate(resetInputs = true) {
    const labels = text()
    for (const field of fields) {
      const record = settings?.providers[field.dataset.provider]
      const locked = record?.source === 'environment'
      field.disabled = !record || locked || busy
      if (!record) continue
      const { effective, saved } = record
      if (resetInputs) {
        field.querySelector('[type=checkbox]').checked = Boolean(saved)
        for (const input of field.querySelectorAll('[data-config]')) input.value = saved?.[input.dataset.config] ?? ''
      }
      toggle(field)
      field.querySelector('[data-effective]').textContent = [
        locked && labels.environment, labels[effective.state], effective.model, effective.host,
      ].filter(Boolean).join(' · ')
    }
    save.disabled = busy || !settings || fields.every(field => field.disabled)
    reload.disabled = busy
  }

  for (const field of fields) field.querySelector('[type=checkbox]').addEventListener('change', () => toggle(field))

  async function load() {
    if (busy) return
    busy = true
    reload.disabled = true
    populate()
    status.textContent = text().loading
    try {
      settings = await json(endpoint)
      status.textContent = ''
    } catch (error) {
      settings = undefined
      status.textContent = error.message
    } finally {
      busy = false
      populate()
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (save.disabled) return
    const providers = Object.fromEntries(fields.filter(field => !field.disabled).map(field => {
      const enabled = field.querySelector('[type=checkbox]').checked
      const value = enabled ? Object.fromEntries([...field.querySelectorAll('[data-config]')]
        .map(input => [input.dataset.config, input.value])) : null
      return [field.dataset.provider, value]
    }))
    busy = true
    save.disabled = true
    reload.disabled = true
    for (const field of fields) field.disabled = true
    try {
      settings = await json(endpoint, post({ revision: settings.revision, providers }))
      status.textContent = text().saved
      populate()
    } catch (error) {
      status.textContent = error.message
    } finally {
      busy = false
      for (const field of fields) field.disabled = settings?.providers[field.dataset.provider].source !== 'profile'
      save.disabled = fields.every(field => field.disabled)
      reload.disabled = false
    }
  })

  reload.addEventListener('click', () => void load())
  return { load, translate: () => populate(false) }
}
