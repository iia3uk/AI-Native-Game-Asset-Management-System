const evidence = {
  ru: { name: 'имя файла', path: 'путь', analysis: 'технический анализ' },
  en: { name: 'file name', path: 'path', analysis: 'technical analysis' },
}

export function renderClassification(container, profile, locale) {
  container.hidden = !profile
  container.replaceChildren()
  if (!profile) return

  const description = document.createElement('p')
  description.textContent = profile.description[locale]
  container.append(description)
  if (profile.tags.length) {
    const tags = document.createElement('ul')
    for (const tag of profile.tags) {
      const entry = document.createElement('li')
      entry.textContent = tag[locale] + ' · ' + evidence[locale][tag.source]
      tags.append(entry)
    }
    container.append(tags)
  }
}
