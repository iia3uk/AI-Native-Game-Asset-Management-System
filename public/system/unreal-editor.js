export function mountUnrealEditor(panel, text, onChange) {
  const call = window.assetViewerDesktop?.unrealEditor
  if (!call) return { load() {}, translate() {} }
  panel.hidden = false
  const choose = panel.querySelector('[data-unreal="choose"]')
  const clear = panel.querySelector('[data-unreal="clear"]')
  const path = panel.querySelector('[data-unreal-path]')
  const status = panel.querySelector('[role="status"]')
  let selected = null
  let message = ''
  let busy = false

  function render() {
    clear.hidden = !selected
    path.hidden = !selected
    path.textContent = selected ?? ''
    status.textContent = message ? text()[message] : ''
  }

  async function load(action = 'list') {
    if (busy) return
    busy = choose.disabled = clear.disabled = true
    message = ''
    render()
    try {
      const result = await call(action)
      if (result?.error) message = result.error === 'invalid' ? 'unrealEditorInvalid' : 'unrealEditorFailed'
      else if (result) {
        selected = result.path
        if (result.changed) {
          message = selected ? 'saved' : 'unrealEditorCleared'
          onChange()
        }
      }
    } catch {
      message = 'unrealEditorFailed'
    } finally {
      busy = choose.disabled = clear.disabled = false
      render()
    }
  }

  choose.addEventListener('click', () => void load('choose'))
  clear.addEventListener('click', () => void load('clear'))
  return { load, translate: render }
}
