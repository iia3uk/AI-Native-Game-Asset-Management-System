const $ = name => document.getElementById('projects-' + name)
const numericLimits = ['maxTriangles', 'maxTextureEdge']

export function projectEditor(form, libraries, text, number) {
  const fields = form.elements
  const choices = $('libraries')
  const values = () => [...choices.querySelectorAll('input:checked')].map(input => input.value)
  const summary = () => {
    const count = values().length
    $('scope-summary').textContent = text().scope(count ? number(count) : '')
  }
  choices.addEventListener('change', summary)

  function show(project) {
    form.reset()
    const selected = new Set(project?.libraryIds ?? [])
    const available = new Map(libraries().map(library => [library.id, library.name]))
    for (const id of selected) if (!available.has(id)) available.set(id, null)
    choices.replaceChildren(...[...available].map(([id, name]) => {
      const label = document.createElement('label')
      const input = document.createElement('input')
      label.className = 'projects-check'
      input.type = 'checkbox'
      input.value = id
      input.checked = selected.has(id)
      const caption = document.createElement('span')
      if (name === null) caption.dataset.missingLibrary = id.slice(0, 8)
      else caption.textContent = name
      label.append(input, caption)
      return label
    }))
    translate()
    for (const field of ['name', 'engine', 'genre', 'style', 'platform', 'brief', 'maxFileMiB', 'defoldProject']) {
      fields[field].value = project?.[field] ?? (field === 'engine' ? 'defold' : '')
    }
    for (const key of numericLimits) fields[key].value = project?.limits[key] ?? ''
    fields.requireVerifiedDependencies.checked = Boolean(project?.limits.requireVerifiedDependencies)
    fields.defoldVersion.value = project?.defoldTarget?.version ?? ''
    fields.defoldBuildSha.value = project?.defoldTarget?.sha1 ?? ''
  }

  function translate() {
    for (const caption of choices.querySelectorAll('[data-missing-library]')) {
      caption.textContent = text().missingLibrary(caption.dataset.missingLibrary)
    }
    summary()
  }

  function read(project) {
    const result = {}
    for (const field of ['name', 'engine', 'genre', 'style', 'platform', 'brief']) result[field] = fields[field].value
    const limits = { ...project?.limits }
    for (const key of numericLimits) {
      delete limits[key]
      if (fields[key].value !== '') limits[key] = fields[key].valueAsNumber
    }
    limits.requireVerifiedDependencies = fields.requireVerifiedDependencies.checked
    const version = fields.defoldVersion.value.trim()
    const sha1 = fields.defoldBuildSha.value
    const defoldTarget = result.engine === 'defold' && version ? { version, ...(sha1 && { sha1 }) } : null
    return { ...result, defoldProject: fields.defoldProject.value.trim(), defoldTarget, libraryIds: values(), limits,
      maxFileMiB: fields.maxFileMiB.valueAsNumber || null,
      archived: project?.archived ?? false, ...(project && { revision: project.revision }) }
  }

  return { show, read, translate }
}
