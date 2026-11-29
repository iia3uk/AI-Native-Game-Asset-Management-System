const buildKey = (version, sha) => sha ? version + '@' + sha : version

export function mountDefoldBuildTarget(panel, { form, json, text }) {
  const version = form.elements.defoldVersion
  const sha = form.elements.defoldBuildSha
  const picker = panel.querySelector('[data-build-picker]')
  const select = panel.querySelector('[data-builds]')
  const status = panel.querySelector('[data-build-status]')
  let builds
  let loading = false

  function render() {
    const selected = buildKey(version.value.trim(), sha.value)
    select.value = builds?.has(selected) ? selected : ''
    status.hidden = !sha.value
    status.textContent = sha.value ? text().engineSha(sha.value) : ''
    if (select.options.length) select.options[0].textContent = text().chooseBuild
  }

  async function discover() {
    if (!panel.open || panel.hidden || loading || builds) return
    loading = true
    try {
      const inventory = await json('/api/index/engines')
      builds = new Map()
      for (const { version, engineSha } of inventory.defold ?? []) {
        if (version) builds.set(buildKey(version, engineSha), { version, engineSha })
      }
      select.replaceChildren(new Option(text().chooseBuild, ''), ...[...builds].map(([key, item]) =>
        new Option(item.version + (item.engineSha ? ' · ' + item.engineSha.slice(0, 7) : ''), key)))
      picker.hidden = !builds.size
      render()
    } catch {
      // Keep manual version entry usable when discovery is unavailable.
    } finally {
      loading = false
    }
  }

  version.addEventListener('input', () => {
    sha.value = ''
    render()
  })
  select.addEventListener('change', () => {
    const editor = builds?.get(select.value)
    if (!editor) return render()
    version.value = editor.version
    sha.value = editor.engineSha ?? ''
    render()
  })
  panel.addEventListener('toggle', () => void discover())
  return { translate: render, discover }
}
