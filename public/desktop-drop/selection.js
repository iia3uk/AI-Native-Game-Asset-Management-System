export const dropLimit = 16

export function readFileDrop(transfer, pathForFile) {
  const files = Array.from(transfer.files)
  if (!files.length) throw new Error('Перетащите папку или файлы из Проводника.')
  if (files.length > dropLimit) throw new Error('Перетащите не больше ' + dropLimit + ' файлов за раз.')
  const entries = new Map()
  for (const item of transfer.items) {
    if (item.kind !== 'file') continue
    const file = item.getAsFile()
    if (!file) continue
    const path = pathForFile(file)
    const entry = item.webkitGetAsEntry?.()
    if (path && entry) entries.set(path, entry.isDirectory ? 'directory' : 'file')
  }
  return files.map(file => {
    const path = pathForFile(file)
    if (!path || path.length > 4096) throw new Error('Не удалось получить путь к выбранному файлу или папке.')
    return { path, kind: entries.get(path) ?? 'unknown' }
  })
}

export function dropSelection(zone, files) {
  if (zone === 'catalog') {
    if (files.every(item => item.kind === 'file')) return { target: 'packages', paths: files.map(item => item.path) }
    if (files.length === 1 && files[0].kind === 'directory') return { target: 'library', paths: [files[0].path] }
    throw new Error('Для индекса перетащите одну папку, для импорта — файлы пакетов. Можно сбросить их прямо на нужный раздел.')
  }
  if (zone === 'packages') return { target: zone, paths: files.map(item => item.path) }
  if (files.length !== 1 || files[0].kind === 'file') throw new Error('Перетащите сюда одну папку.')
  return { target: zone, paths: [files[0].path] }
}
