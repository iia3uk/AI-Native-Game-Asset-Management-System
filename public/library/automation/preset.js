const maxPresetBytes = 8192

function download(preset) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(preset, null, 2) + '\n'], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'asset-viewer-automation.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function mountAutomationPreset(panel, { validate, readSettings, applySettings }) {
  const save = panel.querySelector('[data-download]')
  const load = panel.querySelector('[data-upload]')
  const file = panel.querySelector('input')
  const status = panel.querySelector('[role="status"]')
  let request = 0
  let loading = false
  let locked = false

  function buttons() {
    save.disabled = load.disabled = locked || loading
  }

  async function run(read, finish) {
    if (locked || loading || panel.hidden) return
    const revision = ++request
    loading = true
    buttons()
    status.textContent = ''
    try {
      const preset = await validate(await read())
      if (revision === request && !locked && !panel.hidden) status.textContent = finish(preset)
    } catch (error) {
      if (revision === request) status.textContent = error.message
    } finally {
      if (revision === request) {
        loading = false
        buttons()
      }
    }
  }

  save.addEventListener('click', () => void run(() => ({ version: 1, settings: readSettings() }), preset => {
    download(preset)
    return 'Шаблон скачан.'
  }))
  load.addEventListener('click', () => file.click())
  file.addEventListener('change', () => {
    const selected = file.files[0]
    file.value = ''
    if (!selected) return
    void run(async () => {
      if (selected.size > maxPresetBytes) throw new Error('Файл шаблона не должен превышать 8 КиБ.')
      const value = await selected.text()
      try { return JSON.parse(value.replace(/^\uFEFF/, '')) }
      catch { throw new Error('Не удалось прочитать JSON шаблона.') }
    }, preset => {
      applySettings(preset.settings)
      return 'Шаблон загружен в форму. Проверьте и сохраните сценарий.'
    })
  })

  return {
    update(available, busy) {
      panel.hidden = !available
      locked = busy
      buttons()
    },
    reset() {
      request++
      loading = false
      status.textContent = ''
      buttons()
    },
  }
}
