import { fileInfo } from '../../../files/asset-files.mjs'
import { readVerifiedFile } from '../../../files/read-verified.mjs'
import { unityCollection, unityReference, unityField, unityVector } from '../../../materials/unity/yaml.mjs'

export const prefabVersion = 5
export const prefabMethod = 'unity-text-prefab'
export const textLimit = 2 * 1024 ** 2

export class PrefabInputError extends Error {}

export function requirePrefab(condition, issue) {
  if (!condition) throw new PrefabInputError(issue)
}

export const localId = value => {
  const ref = unityReference(value)
  return ref && !ref.guid ? ref.fileID : null
}

export const vector3 = (body, key) => unityVector(unityField(body, key) ?? '', ['x', 'y', 'z'])

export function unityList(body, key, issue, label = '') {
  if (unityField(body, key) === '[]') return []
  const lines = unityCollection(body, key).split(/\r?\n/).filter(line => line.trim())
  const prefix = '  - ' + label
  const values = lines.map(line => line.startsWith(prefix) ? line.slice(prefix.length).trim() : '')
  requirePrefab(values.length > 0 && values.length <= 512 && values.every(Boolean), issue)
  return values
}

export function objectDocuments(text, { allowStripped = false } = {}) {
  const boundaries = [...text.matchAll(/^--- !u!(\d{1,4}) &(-?\d{1,20})([ \t][^\r\n]*)?\r?\n/gm)]
  requirePrefab(/^%YAML[ \t]/.test(text) && boundaries.length > 0 && boundaries.length <= 2048, 'unity-prefab-text-layout')
  const ids = new Map()
  for (const [index, header] of boundaries.entries()) {
    const [, type, id, suffix] = header
    const stripped = suffix?.trim() === 'stripped'
    requirePrefab(id !== '0' && (!suffix?.trim() || (allowStripped && stripped)) && !ids.has(id), 'unity-prefab-text-layout')
    ids.set(id, { type, body: text.slice(header.index + header[0].length, boundaries[index + 1]?.index), stripped })
  }
  return ids
}

export async function verifiedUnityText(root, entry, signal) {
  const file = entry?.output?.startsWith('Source/') && await fileInfo(root, entry.output)
  if (!file || file.info.size !== entry.size || file.info.size > textLimit) return null
  const changed = () => new Error('Staged Unity text changed.')
  const { prefix, hash } = await readVerifiedFile(root, file, { capture: file.info.size, changed, signal })
  if (hash !== entry.hash) throw changed()
  return prefix.toString('utf8').replace(/^\uFEFF/, '')
}

export async function referencedUnityText(root, sources, reference, ext, issue, signal) {
  const entry = sources.get(reference?.guid)
  requirePrefab(entry?.output && entry.fileIDs.includes(reference.fileID) && entry.sourcePath.toLowerCase().endsWith(ext), issue)
  const text = await verifiedUnityText(root, entry, signal)
  requirePrefab(text, issue)
  return text
}
