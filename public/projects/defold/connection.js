import { mountDefoldBuildTarget } from './build-target.js'

export function mountDefoldConnection(panel, { form, json, post, run, project, text, number }) {
  const field = form.elements.defoldProject
  const engine = form.elements.engine
  const browse = panel.querySelector('[data-browse]')
  const scan = panel.querySelector('[data-scan]')
  const status = panel.querySelector('[data-status]')
  const types = panel.querySelector('[data-types]')
  const chooser = window.assetViewerDesktop?.chooseFolder
  const build = mountDefoldBuildTarget(panel, { form, json, text })
  let report

  function reset() {
    panel.hidden = engine.value !== 'defold'
    browse.hidden = !chooser
    scan.disabled = !project()?.defoldProject || project().defoldProject !== field.value.trim()
    report = null
    types.replaceChildren()
    translate()
    build.discover()
  }

  function translate() {
    status.textContent = report ? [report.title, report.physics, text().resourceCount(number(report.total), report.total),
      report.truncated && text().scanLimit].filter(Boolean).join(' · ') : ''
    for (const item of types.children) item.textContent = '.' + item.dataset.extension + ' · ' + number(Number(item.dataset.count))
    build.translate()
  }

  browse.addEventListener('click', () => void run(async () => {
    const folder = await chooser()
    if (!folder) return
    field.value = folder.replace(/[\\/]$/, '') + '/game.project'
    reset()
  }))
  scan.addEventListener('click', () => void run(async () => {
    const current = project()
    report = await json('/api/index/projects/' + current.id + '/defold-resources', post({}))
    types.replaceChildren(...Object.entries(report.counts).sort().map(([ext, count]) => {
      const item = document.createElement('li')
      item.dataset.extension = ext
      item.dataset.count = count
      return item
    }))
    translate()
  }))
  engine.addEventListener('change', reset)
  field.addEventListener('input', reset)
  return { reset, translate }
}
