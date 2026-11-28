let language = 'ru'
const workspaces = new Map()

export function bindWorkspaceLanguage(select, render) {
  workspaces.set(select, render)
  select.value = language
  render()
  select.addEventListener('change', () => {
    const next = select.value === 'en' ? 'en' : 'ru'
    if (next === language) {
      select.value = language
      return
    }
    language = next
    for (const field of workspaces.keys()) field.value = language
    for (const update of workspaces.values()) update()
  })
}
