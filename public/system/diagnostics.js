export function mountDiagnostics(panel, { json, post, text, language }) {
  const values = panel.querySelector('dl')
  const status = panel.querySelector('[role=status]')
  const result = panel.querySelector('[data-result]')
  const refresh = panel.querySelector('[data-label=refresh]')
  const check = panel.querySelector('[data-label=checkIndex]')
  const backup = panel.querySelector('[data-label=backup]')
  const endpoint = '/api/index/diagnostics'
  let snapshot
  let lastCheck
  let backupPath
  let busy = false

  function render() {
    const labels = text()
    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
    const numbers = new Intl.NumberFormat(language(), { maximumFractionDigits: 1 })
    const bytes = value => {
      if (value == null) return labels.unavailable
      const unit = value > 0 ? Math.min(units.length - 1, Math.floor(Math.log2(value) / 10)) : 0
      return numbers.format(value / 1024 ** unit) + ' ' + units[unit]
    }
    values.replaceChildren()
    if (snapshot) {
      const { runtime, paths, index, diskBytes, thumbnails, decoders, startupLog } = snapshot
      const rows = [
        ['runtime', [runtime.version, runtime.platform + ' ' + runtime.arch, 'Node ' + runtime.node,
          runtime.electron && 'Electron ' + runtime.electron].filter(Boolean).join(' · ')],
        ['data', paths.data], ['logs', paths.logs + ' · ' + labels[startupLog ? 'errorLog' : 'noErrorLog']],
        ['disk', bytes(diskBytes)],
        ['index', [labels[index.state], index.bytes !== undefined && bytes(index.bytes + (index.walBytes ?? 0))].filter(Boolean).join(' · ')],
        ['thumbnails', thumbnails ? thumbnails.entries + ' · ' + bytes(thumbnails.bytes) + ' / ' + bytes(thumbnails.limit) : labels.unavailable],
        ['unity', labels[decoders.unity]], ['unreal', labels[decoders.unreal]],
      ]
      for (const [key, value] of rows) {
        const term = document.createElement('dt')
        const data = document.createElement('dd')
        term.textContent = labels[key]
        data.textContent = value
        values.append(term, data)
      }
    }
    result.textContent = lastCheck ? [
      labels[lastCheck.state], lastCheck.version !== undefined && labels.schema + ' ' + lastCheck.version + ' / ' + lastCheck.expected,
    ].filter(Boolean).join(' · ') : backupPath ? labels.backupSaved + ' · ' + backupPath : ''
    refresh.disabled = busy
    check.disabled = backup.disabled = busy || snapshot?.index.state !== 'present'
  }

  async function run(action) {
    if (busy) return
    busy = true
    render()
    status.textContent = text()[action === 'check' ? 'checking' : action === 'backup' ? 'backingUp' : 'loading']
    try {
      if (action) {
        const output = await json(endpoint + '/' + action, post({}))
        lastCheck = action === 'check' ? output : null
        backupPath = output.path
      } else {
        snapshot = await json(endpoint)
      }
      status.textContent = ''
    } catch (error) {
      status.textContent = error.message
    } finally {
      busy = false
      render()
    }
  }

  refresh.addEventListener('click', () => void run())
  check.addEventListener('click', () => void run('check'))
  backup.addEventListener('click', () => void run('backup'))
  return { load: () => void run(), translate: render }
}
