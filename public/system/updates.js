export function mountUpdates(panel, text) {
  const call = window.assetViewerDesktop?.updates
  const button = panel.querySelector('button')
  const version = panel.querySelector('[data-version]')
  const status = panel.querySelector('[role="status"]')
  let value
  let busy = false

  function translate() {
    version.textContent = value?.version ? text().updateVersion + ' ' + value.version : ''
    status.textContent = value?.state ? text()['update_' + value.state] :
      value && !value.enabled ? text().updateInstalledOnly : ''
  }

  async function load(action = 'status') {
    if (!call || busy) return
    busy = button.disabled = true
    if (action === 'check') {
      value = { ...value, state: 'busy' }
      translate()
    }
    try {
      value = await call(action)
    } catch {
      value = { ...value, state: 'failed' }
    } finally {
      busy = false
      button.disabled = !value?.enabled
      translate()
    }
  }

  button.addEventListener('click', () => void load('check'))
  return { load, translate }
}
