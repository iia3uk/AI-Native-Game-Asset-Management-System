import { lstat } from 'node:fs/promises'
import { dirname, extname, relative } from 'node:path'
import { checkedPath, fileInfo, portablePath } from '../../files/asset-files.mjs'

export const fabFileId = /^(?:[a-f\d]{24}|[a-f\d]{32})$/i

export async function fabNativeFile(library, packId, fileId, document) {
  if (document?.id !== packId || !fabFileId.test(fileId) || !Array.isArray(document.files)) return null
  const matches = document.files.filter(file => file?.id === fileId)
  if (matches.length !== 1) return null
  const entry = matches[0]
  if (typeof entry.path !== 'string' || entry.path.includes('\\')) return null
  const parts = entry.path.split('/')
  if (parts.some(part => !part || part === '.' || part === '..' || part.includes(':'))) return null
  if (['Unpacked', 'Previews'].includes(parts[0]) && parts[1] !== packId) return null
  const file = await fileInfo(library, entry.path)
  if (!file) return null
  const ext = extname(file.path).slice(1).toLowerCase()
  if (typeof entry.ext !== 'string' || entry.ext.toLowerCase() !== ext) return null
  const extracted = parts.length >= 4 && parts[0] === 'Unpacked' && parts[1] === packId
  const packRoot = extracted && await checkedPath(library, parts.slice(0, 3).join('/'))
  const root = packRoot || dirname(file.path)
  return { root, packRoot, catalogPath: entry.path, file: { id: fileId, name: parts.at(-1), ext,
    path: portablePath(relative(root, file.path)) } }
}

export async function fabUnrealSource(entry) {
  if (!['uasset', 'umap'].includes(entry.file.ext)) return null
  const parts = entry.file.path.split('/')
  const content = parts.findIndex(part => part.toLowerCase() === 'content')
  if (content >= 0 && content < parts.length - 1) {
    const path = await checkedPath(entry.root, parts.slice(0, content + 1).join('/'))
    if (path && (await lstat(path)).isDirectory()) return path
  }
  return entry.root
}
