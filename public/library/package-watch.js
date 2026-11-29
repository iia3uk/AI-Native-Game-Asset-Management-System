export function mountPackageWatch(panel, onToggle) {
  const summary = panel.querySelector('summary')
  const buttons = panel.querySelectorAll('button[data-format]')
  for (const button of buttons) {
    button.addEventListener('click', () => onToggle(button.dataset.format))
  }

  return {
    label(format) {
      return [...buttons].find(button => button.dataset.format === format)?.textContent.trim() ?? format
    },
    update(library, busy, title) {
      const formats = library?.packageWatchFormats ?? []
      summary.textContent = formats.length ? title + ' · ' + formats.length : title
      for (const button of buttons) {
        button.disabled = busy || !library
        button.setAttribute('aria-pressed', String(formats.includes(button.dataset.format)))
      }
    },
  }
}
