export function mountDefoldBuilders(panel, text) {
  const call = window.assetViewerDesktop?.defoldBuilders
  if (!call) return { load() {}, translate() {} }
  panel.hidden = false
  const list = panel.querySelector('ul')
  const status = panel.querySelector('[role="status"]')
  const connect = panel.querySelector('[data-builder="connect"]')
  const clear = panel.querySelector('[data-builder="clear"]')
  let builders = []
  let message = ''
  let busy = false

  function render() {
    status.textContent = message ? text()[message] : (builders.length ? '' : text().defoldBuilderHint)
    clear.hidden = builders.length === 0
    list.replaceChildren(...builders.map(({ build, executable }) => {
      const item = document.createElement('li')
      item.textContent = build ? 'Bob ' + build.version + ' · ' + build.sha1.slice(0, 7) : text().defoldBuilderUnavailable
      const path = document.createElement('small')
      path.textContent = executable
      item.append(path)
      return item
    }))
  }

  async function load(action = 'list') {
    if (busy) return
    busy = connect.disabled = clear.disabled = true
    message = action === 'connect' ? 'defoldBuilderChecking' : ''
    render()
    try {
      const result = await call(action)
      message = result?.error === 'invalid' ? 'defoldBuilderInvalid' : (result?.error ? 'defoldBuilderUnavailable' : '')
      const state = action === 'list' ? result : await call('list')
      if (state) builders = state.builders
    } catch {
      message = 'defoldBuilderUnavailable'
    } finally {
      busy = connect.disabled = clear.disabled = false
      render()
    }
  }

  connect.addEventListener('click', () => void load('connect'))
  clear.addEventListener('click', () => void load('clear'))
  return { load, translate: render }
}
