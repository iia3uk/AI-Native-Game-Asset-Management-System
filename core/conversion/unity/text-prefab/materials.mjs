import { bundleSurface } from '../materials/bundle-surface.mjs'
import { packageLitMaterial } from '../materials/authored/source.mjs'
import { requirePrefab } from './documents.mjs'

export const materialIssue = 'unity-prefab-material-unsupported'

export function textPrefabMaterials(document, sources) {
  const indices = new Map()
  const slots = []
  const defaultSrgb = new Set()

  function materialIndex(reference) {
    requirePrefab(reference, materialIssue)
    const key = (reference.guid ?? '') + ':' + reference.fileID
    if (indices.has(key)) return indices.get(key)
    requirePrefab(indices.size < 128, materialIssue)
    let preview = { name: 'Default', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.5 } }
    if (reference.guid || reference.fileID !== '0') {
      const authored = sources.materialSources.get(reference.guid)
      const material = authored?.fileID === reference.fileID && packageLitMaterial(authored)
      const surface = bundleSurface(material)
      requirePrefab(surface && !surface.issue && !surface.issues?.length &&
        ['OPAQUE', 'MASK'].includes(surface.alphaMode), materialIssue)
      // The constructed name maps one GLB slot to its exact Unity material reference.
      preview = { name: 'Unity ' + key }
      slots.push({ name: preview.name, reference })
      if (material.profile === 'standard') {
        const color = material.textures.find(slot => slot.property === '_MainTex')?.texture
        if (color?.fileID === '2800000' && color.guid) defaultSrgb.add(color.guid)
      }
    }
    const index = document.materials.push(preview) - 1
    indices.set(key, index)
    return index
  }

  return { materialIndex, recipe: { slots, defaultSrgb, diagnostic: 'unity-prefab' } }
}
