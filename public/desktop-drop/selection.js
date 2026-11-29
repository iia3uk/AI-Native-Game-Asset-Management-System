import { tr, viewerError } from '../viewer/language.js'
export const dropLimit = 16

export function readFileDrop(transfer, pathForFile) {
  const files = Array.from(transfer.files)
  if (!files.length) throw viewerError(() => tr('Перетащите папку или файлы из Проводника.', 'Drop folders or files from File Explorer.'))
  if (files.length > dropLimit) throw viewerError(() => tr('Перетащите не больше ', 'Drop no more than ') + dropLimit + tr(' файлов за раз.', ' files at a time.'))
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
    if (!path || path.length > 4096) throw viewerError(() => tr('Не удалось получить путь к выбранному файлу или папке.', 'Could not read the path to the selected file or folder.'))
    return { path, kind: entries.get(path) ?? 'unknown' }
  })
}

export function dropSelection(zone, files) {
  if (zone === 'catalog') {
    if (files.every(item => item.kind === 'file')) return { target: 'packages', paths: files.map(item => item.path) }
    if (files.length === 1 && files[0].kind === 'directory') return { target: 'library', paths: [files[0].path] }
    throw viewerError(() => tr('Для индекса перетащите одну папку, для импорта — файлы пакетов. Можно сбросить их прямо на нужный раздел.', 'Drop one folder to index it, or package files to import them. You can also drop them on the relevant section.'))
  }
  if (zone === 'packages') return { target: zone, paths: files.map(item => item.path) }
  if (files.length !== 1 || files[0].kind === 'file') throw viewerError(() => tr('Перетащите сюда одну папку.', 'Drop one folder here.'))
  return { target: zone, paths: [files[0].path] }
}
