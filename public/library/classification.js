const evidence = { name: 'имя файла', path: 'путь', analysis: 'технический анализ' }

export function renderClassification(container, profile) {
  container.hidden = !profile
  container.replaceChildren()
  if (!profile) return

  const description = document.createElement('p')
  description.textContent = profile.description.ru
  container.append(description)
  if (profile.tags.length) {
    const tags = document.createElement('ul')
    for (const tag of profile.tags) {
      const entry = document.createElement('li')
      entry.textContent = tag.ru + ' · ' + evidence[tag.source]
      tags.append(entry)
    }
    container.append(tags)
  }
}
