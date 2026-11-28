import { mountDefoldBuildTarget } from './build-target.js'

export function mountDefoldConnection(panel, { form, json, post, run, project }) {
  const field = form.elements.defoldProject
  const engine = form.elements.engine
  const browse = panel.querySelector('[data-browse]')
  const scan = panel.querySelector('[data-scan]')
  const status = panel.querySelector('[data-status]')
  const types = panel.querySelector('[data-types]')
  const chooser = window.assetViewerDesktop?.chooseFolder
  const refreshBuild = mountDefoldBuildTarget(panel, { form, json })

  function reset() {
    panel.hidden = engine.value !== 'defold'
    browse.hidden = !chooser
    scan.disabled = !project()?.defoldProject || project().defoldProject !== field.value.trim()
    status.textContent = ''
    types.replaceChildren()
    refreshBuild()
  }

  browse.addEventListener('click', () => void run(async () => {
    const folder = await chooser()
    if (!folder) return
    field.value = folder.replace(/[\\/]$/, '') + '/game.project'
    reset()
  }))
  scan.addEventListener('click', () => void run(async () => {
    const current = project()
    const result = await json('/api/index/projects/' + current.id + '/defold-resources', post({}))
    status.textContent = [result.title, result.physics, result.total + ' ресурсов',
      result.truncated ? 'достигнут лимит сканирования' : ''].filter(Boolean).join(' · ')
    types.replaceChildren(...Object.entries(result.counts).sort().map(([ext, count]) => {
      const item = document.createElement('li')
      item.textContent = '.' + ext + ' · ' + count
      return item
    }))
  }))
  engine.addEventListener('change', reset)
  field.addEventListener('input', reset)
  return { reset }
}
