export function overviewRow({ title, details, badge, action, id, libraryId, status }) {
  const row = document.createElement('li')
  const button = document.createElement('button')
  const main = document.createElement('span')
  const name = document.createElement('strong')
  const info = document.createElement('small')
  const count = document.createElement('span')
  button.type = 'button'
  button.className = 'overview-row'
  button.dataset.go = action
  button.dataset.id = id
  if (libraryId) button.dataset.library = libraryId
  if (status) button.dataset.status = status
  name.textContent = title
  info.textContent = details
  count.className = 'overview-row-status'
  count.textContent = badge
  main.append(name, info)
  button.append(main, count)
  row.append(button)
  return row
}
