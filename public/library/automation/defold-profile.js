const label = ({ name, platform, defoldTarget }) =>
  [name, platform, defoldTarget && 'Defold ' + defoldTarget.version].filter(Boolean).join(' · ')

export function defoldProfileField(form) {
  const select = form.elements.defoldProfileProject
  const standard = select.options[0]
  const hint = form.querySelector('[data-defold-profile-saved]')
  let choices = []
  let saved

  function fill(value) {
    const options = choices.filter(project => project.engine === 'defold' && !project.archived)
    if (saved && !options.some(project => project.id === saved.id)) options.push(saved)
    select.replaceChildren(standard, ...options.map(project => new Option(label(project), project.id)))
    select.value = value
  }

  return {
    set(value, selected) {
      saved = value
      fill(selected ?? saved?.id ?? '')
    },
    setChoices(next) {
      choices = next
      fill(select.value)
    },
    render(labels, number) {
      const enabled = form.elements.imports.checked && Boolean(form.elements.defoldDestination.value.trim())
      select.disabled = !enabled
      hint.hidden = !enabled || !saved || select.value !== saved.id
      hint.textContent = hint.hidden ? '' : [
        labels.defoldProfileSaved(saved.revision),
        saved.defoldTarget && 'Defold ' + saved.defoldTarget.version,
        saved.limits.maxTriangles && labels.defoldTriangleBudget(number(saved.limits.maxTriangles)),
        saved.limits.maxTextureEdge && labels.defoldTextureBudget(number(saved.limits.maxTextureEdge)),
        saved.maxFileMiB && labels.defoldFileBudget(number(saved.maxFileMiB)),
      ].filter(Boolean).join(' · ')
    },
  }
}
