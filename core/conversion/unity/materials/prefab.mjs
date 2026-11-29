import { lstat } from 'node:fs/promises'
import { restoreAuthoredUnityMaterials } from './authored/publish.mjs'
import { restorePrefabColor } from './prefab-color.mjs'

export async function restorePrefabMaterials(file, assignments, sources, root, bridge, budget, signal) {
  if (!Array.isArray(assignments) || !assignments.length || assignments.length > 128) return {}
  const slots = assignments.filter(row => typeof row?.name === 'string').map(({ name, guid, fileID }) =>
    ({ name, reference: { guid, fileID } }))
  const authoredNames = new Set(slots.filter(({ reference }) =>
    sources.materialSources?.get(reference.guid)?.fileID === reference.fileID &&
    sources.byGuid.get(reference.guid)?.kind === 'material').map(slot => slot.name))
  const pbr = authoredNames.size ? await restoreAuthoredUnityMaterials(file, {
    slots: slots.filter(slot => authoredNames.has(slot.name)), diagnostic: 'unity-prefab', preserveConvertedMaps: true,
  }, sources, root, budget, signal) : null
  const pending = assignments.filter(row => !pbr?.withBaseColor?.has(row?.name))
  const color = pending.length ? await restorePrefabColor(
    pbr?.bindings.slots ? { ...file, info: await lstat(file.path) } : file, pending, sources, root, bridge, signal,
  ) : {}
  const images = new Map([...(pbr?.sources ?? []), ...(color.sources ?? [])].map(image => [image.path, image]))
  return {
    changed: Boolean(pbr?.bindings.slots || color.restored),
    bindings: pbr?.bindings,
    issues: [...new Set([...(pbr?.issues ?? []), ...(color.issues ?? [])])],
    sources: [...images.values()],
  }
}
