import { json, post } from '../../shared/http.js'

export function nativeFileRoute(folder, pack, operation, file) {
  const catalog = folder ? `folder/${encodeURIComponent(folder.id)}` : `packs/${encodeURIComponent(pack.id)}`
  return `/api/${catalog}/${operation}/${encodeURIComponent(file.id)}`
}

export async function ensurePreview(file, folder, pack) {
  if (!file.convertible || file.preview || !(folder || pack)) return file
  const { preview } = await json(nativeFileRoute(folder, pack, 'blend', file), post({}))
  return { ...file, preview, previewFormat: 'glb' }
}
