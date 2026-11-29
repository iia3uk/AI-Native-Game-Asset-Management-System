import { unityField } from '../../../../materials/unity/yaml.mjs'
import { localId, objectDocuments, requirePrefab, verifiedUnityText } from '../documents.mjs'
import { instanceLayout, instanceOverride, instanceReference, readPrefabInstance, readStrippedObject } from './instance.mjs'
import { applyPrefabOverride, replaceField, replaceList } from './overrides.mjs'

const maxDepth = 8
const maxDocuments = 2048
const maxExpandedBytes = 16 * 1024 ** 2
const zero = '{fileID: 0}'
const reference = id => '{fileID: ' + id + '}'

function localReference(value, ids) {
  const id = localId(value)
  requirePrefab(id === '0' || ids.has(id), instanceReference)
  return reference(id === '0' ? id : ids.get(id))
}

function cloneBody(row, ids, parent) {
  let body = row.body
  if (row.type !== '1') {
    body = replaceField(body, 'm_GameObject', localReference(unityField(body, 'm_GameObject'), ids), instanceLayout)
  }
  if (row.type === '4') {
    const father = parent === undefined ? localReference(unityField(body, 'm_Father'), ids) : reference(parent)
    body = replaceField(body, 'm_Father', father, instanceLayout)
  }
  if (row.type === '137') {
    body = replaceField(body, 'm_RootBone', localReference(unityField(body, 'm_RootBone'), ids), instanceLayout)
  }
  const list = { 1: 'm_Component', 4: 'm_Children', 137: 'm_Bones' }[row.type]
  if (!list || unityField(body, list) === '[]') return body
  const prefix = row.type === '1' ? '  - component: ' : '  - '
  return replaceList(body, list, line => {
    requirePrefab(line.startsWith(prefix), instanceLayout)
    return prefix + localReference(line.slice(prefix.length), ids)
  }, instanceLayout)
}

function instanceIds(source, instance, stripped, allocate) {
  const ids = new Map()
  for (const [alias, { ref, type, kind }] of stripped) {
    const origin = source.documents.get(ref.fileID)
    requirePrefab(ref.guid === instance.source.guid && source.addressable.has(ref.fileID) &&
      origin?.type === type && origin.body.split(/\r?\n/, 1)[0] === kind && !ids.has(ref.fileID), instanceReference)
    ids.set(ref.fileID, alias)
  }
  requirePrefab(instance.parent === '0' || ids.has(source.root), instanceReference)
  for (const id of source.documents.keys()) if (!ids.has(id)) ids.set(id, allocate())
  return ids
}

function overrideDocuments(source, instance) {
  const patches = new Map()
  const applied = new Set()
  for (const change of instance.overrides) {
    const { target, property } = change
    const id = target.fileID
    const key = id + ':' + property
    requirePrefab(target.guid === instance.source.guid && source.addressable.has(id), instanceReference)
    requirePrefab(!applied.has(key), instanceOverride)
    applied.add(key)
    const row = patches.get(id) ?? source.documents.get(id)
    patches.set(id, { ...row, body: applyPrefabOverride(row, change) })
  }
  return patches
}

export async function expandPrefab(root, entry, sources, signal) {
  const cached = new Map()
  const stack = new Set()
  let bytes = maxExpandedBytes
  async function resolve(current) {
    requirePrefab(stack.size < maxDepth && !stack.has(current.id), instanceReference)
    if (cached.has(current.id)) return cached.get(current.id)
    signal.throwIfAborted()
    stack.add(current.id)
    const text = await verifiedUnityText(root, current, signal)
    requirePrefab(text && (bytes -= text.length * 2) >= 0, stack.size > 1 ? instanceLayout : 'unity-prefab-text-layout')
    const original = objectDocuments(text, { allowStripped: true })
    const documents = new Map()
    const instances = new Map()
    const stripped = []
    for (const [id, row] of original) {
      if (row.stripped) stripped.push([id, readStrippedObject(row)])
      else if (row.type === '1001') instances.set(id, { ...readPrefabInstance(row.body), aliases: [] })
      else documents.set(id, row)
    }
    for (const alias of stripped) {
      const instance = instances.get(alias[1].instance)
      requirePrefab(instance, instanceReference)
      instance.aliases.push(alias)
    }
    const addressable = new Set([...documents.keys(), ...stripped.map(([id]) => id)])
    let next = -1
    let depth = 1
    const allocate = () => {
      while (original.has(String(next))) next--
      return String(next--)
    }
    for (const instance of instances.values()) {
      requirePrefab(instance.parent === '0' || original.get(instance.parent)?.type === '4' &&
        !original.get(instance.parent).stripped, instanceReference)
      const base = sources.get(instance.source.guid)
      requirePrefab(base && /\.prefab$/i.test(base.sourcePath), instanceReference)
      const source = await resolve(base)
      depth = Math.max(depth, source.depth + 1)
      requirePrefab(depth <= maxDepth, instanceLayout)
      requirePrefab(documents.size + source.documents.size <= maxDocuments, instanceLayout)
      const ids = instanceIds(source, instance, instance.aliases, allocate)
      const patches = overrideDocuments(source, instance)
      for (const [sourceId, record] of source.documents) {
        const row = patches.get(sourceId) ?? record
        requirePrefab((bytes -= row.body.length * 2) >= 0, instanceLayout)
        const body = cloneBody(row, ids, sourceId === source.root ? instance.parent : undefined)
        documents.set(ids.get(sourceId), { type: row.type, body })
      }
    }
    const roots = [...documents].filter(([, row]) => row.type === '4' && unityField(row.body, 'm_Father') === zero)
    requirePrefab(roots.length === 1, instances.size ? instanceLayout : 'unity-prefab-text-layout')
    const expanded = { documents, addressable, root: roots[0][0], depth }
    stack.delete(current.id)
    cached.set(current.id, expanded)
    return expanded
  }
  return (await resolve(entry)).documents
}
