const maxPresetBytes = 8192

function download(preset) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(preset, null, 2) + '\n'], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'asset-viewer-automation.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function mountAutomationPreset(panel, { validate, readSettings, applySettings, text, errorText }) {
  const save = panel.querySelector('[data-download]')
  const load = panel.querySelector('[data-upload]')
  const file = panel.querySelector('input')
  const status = panel.querySelector('[role="status"]')
  let request = 0
  let loading = false
  let locked = false
  let notice

  function translate() {
    status.textContent = notice?.error ? errorText(notice.error) : text()[notice?.key] ?? ''
  }

  function buttons() {
    save.disabled = load.disabled = locked || loading
  }

  async function run(read, finish) {
    if (locked || loading || panel.hidden) return
    const revision = ++request
    loading = true
    buttons()
    notice = null
    translate()
    try {
      const preset = await validate(await read())
      if (revision === request && !locked && !panel.hidden) {
        notice = { key: finish(preset) }
        translate()
      }
    } catch (error) {
      if (revision === request) {
        notice = error.label ? { key: error.label } : { error }
        translate()
      }
    } finally {
      if (revision === request) {
        loading = false
        buttons()
      }
    }
  }

  save.addEventListener('click', () => void run(() => ({ version: 1, settings: readSettings() }), preset => {
    download(preset)
    return 'downloadDone'
  }))
  load.addEventListener('click', () => file.click())
  file.addEventListener('change', () => {
    const selected = file.files[0]
    file.value = ''
    if (!selected) return
    void run(async () => {
      if (selected.size > maxPresetBytes) throw Object.assign(new Error(), { label: 'presetSize' })
      const value = await selected.text()
      try { return JSON.parse(value.replace(/^\uFEFF/, '')) }
      catch { throw Object.assign(new Error(), { label: 'presetJson' }) }
    }, preset => {
      applySettings(preset.settings)
      return 'uploadDone'
    })
  })

  return {
    translate,
    update(available, busy) {
      panel.hidden = !available
      locked = busy
      buttons()
    },
    reset() {
      request++
      loading = false
      notice = null
      translate()
      buttons()
    },
  }
}
