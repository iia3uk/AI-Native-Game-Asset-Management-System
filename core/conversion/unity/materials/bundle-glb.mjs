import { readFile, writeFile } from 'node:fs/promises'
import { encodeGlb } from '../../glb.mjs'
import { bundleGlbParts } from '../bundle-glb-parts.mjs'
import { bundleImages } from './bundle-image.mjs'
import { bundleTarget } from './bundle-material.mjs'
import { litPreview } from './lit-preview.mjs'
import { bundleSurface } from './bundle-surface.mjs'
import { hdrpPreview } from './hdrp-preview.mjs'
import { unlitExtension, unlitPreview } from './unlit-preview.mjs'
import { unlitProfile } from './unlit-profile.mjs'

export async function applyBundleMaterials(file, entry, output, objects, budget, signal) {
  const bindings = entry.meshMaterials
  if (bindings.status !== 'linked') return { status: bindings.status }
  const bytes = await readFile(file.path, { signal })
  const model = bundleGlbParts(bytes)
  const primitives = model?.document.meshes?.[0]?.primitives
  if (model?.document.meshes?.length !== 1 || !Array.isArray(primitives) || primitives.length !== bindings.slots.length ||
      model.document.buffers?.length !== 1 || !Array.isArray(model.document.bufferViews)) return { status: 'slot-count' }
  const { document, data } = model
  const images = bundleImages(document, data, budget)
  const materials = new Map()
  const gltfMaterials = []
  const issues = new Set()
  const channels = new Set()
  const extensions = new Set(document.extensionsUsed)
  for (const [index, reference] of bindings.slots.entries()) {
    signal?.throwIfAborted()
    const source = bundleTarget(objects, bindings.rendererMember ?? entry.member, reference, 21)
    const material = source?.material
    const surface = bundleSurface(material)
    if (!surface) {
      issues.add(!source ? 'material-reference-missing' : 'unsupported-shader-or-alpha')
      continue
    }
    if (!surface.alphaMode) {
      issues.add(surface.issue)
      continue
    }
    const primitive = primitives[index]
    const uv = [0, 1, 2, 3].map(index => Number(primitive.attributes?.['TEXCOORD_' + index] !== undefined)).join('')
    const tangent = primitive.attributes?.TANGENT !== undefined && primitive.attributes?.NORMAL !== undefined
    const key = source.id + ':' + uv + ':' + tangent
    if (!materials.has(key)) {
      const buildPreview = unlitProfile(material.profile) ? unlitPreview : material.profile === 'hdrp-lit' ? hdrpPreview : litPreview
      const result = await buildPreview(source, primitive, surface, { output, objects, images, extensions, signal })
      for (const issue of result.issues) issues.add(issue)
      for (const channel of result.channels) channels.add(channel)
      if (!result.preview) continue
      materials.set(key, gltfMaterials.length)
      gltfMaterials.push(result.preview)
    }
    primitive.material = materials.get(key)
    if (primitive.attributes?.COLOR_0 !== undefined) {
      // These shaders read their base texture and tint. Keep authored vertex colors as data.
      primitive.attributes._UNITY_COLOR_0 = primitive.attributes.COLOR_0
      delete primitive.attributes.COLOR_0
    }
  }
  if (!materials.size) return { status: 'unavailable', issues: [...issues] }
  document.materials = gltfMaterials
  if (extensions.size) document.extensionsUsed = [...extensions]
  const { binarySize, mapsBytes } = images.finish()
  await writeFile(file.path, encodeGlb(document, images.buffers, binarySize), { signal })
  budget.remaining -= mapsBytes
  return {
    status: issues.size ? 'partial' : 'bound', issues: [...issues], channels: [...channels],
    alphaCutout: gltfMaterials.some(material => material.alphaMode === 'MASK'),
    alphaBlend: gltfMaterials.some(material => material.alphaMode === 'BLEND'),
    doubleSided: gltfMaterials.some(material => material.doubleSided),
    specular: gltfMaterials.some(material => material.extensions?.KHR_materials_specular),
    secondaryUv: gltfMaterials.some(usesSecondaryUv),
    unlit: gltfMaterials.some(material => material.extensions?.[unlitExtension]),
  }
}

function usesSecondaryUv(material) {
  const pbr = material.pbrMetallicRoughness
  const specular = material.extensions?.KHR_materials_specular
  return [pbr?.baseColorTexture, pbr?.metallicRoughnessTexture, material.normalTexture, material.occlusionTexture,
    material.emissiveTexture, specular?.specularColorTexture].some(map => map?.texCoord > 0)
}
