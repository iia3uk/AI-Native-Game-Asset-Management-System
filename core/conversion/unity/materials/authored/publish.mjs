import { readFile, writeFile } from 'node:fs/promises'
import { encodeGlb } from '../../../glb.mjs'
import { bundleGlbParts } from '../../bundle-glb-parts.mjs'
import { bundleImages } from '../bundle-image.mjs'
import { bundleSurface } from '../bundle-surface.mjs'
import { hdrpPreview } from '../hdrp-preview.mjs'
import { litPreview } from '../lit-preview.mjs'
import { packageLitMaterial } from './source.mjs'
import { readPackageMaterialTexture } from './textures.mjs'
import { retainConvertedMaps } from './converted-maps.mjs'

const MiB = 1024 ** 2
const unavailable = issue => ({ bindings: { status: 'unavailable', slots: 0, channels: [] }, issues: [issue] })

export async function restoreAuthoredUnityMaterials(file, recipe, sources, root, budget, signal) {
  const { slots: assignments, diagnostic, limited, preserveConvertedMaps, defaultSrgb } = recipe
  const slotIssue = diagnostic + '-slot-unavailable'
  if (limited || file.info.size > 128 * MiB) return unavailable(diagnostic + '-limit')
  const parts = bundleGlbParts(await readFile(file.path, { signal }))
  const { document, data } = parts ?? {}
  if (document?.buffers?.length !== 1 || document.buffers[0].uri || !Array.isArray(document.bufferViews) ||
      !Array.isArray(document.materials) || document.materials.length > 256) return unavailable(slotIssue)
  const idsByName = Map.groupBy(document.materials.keys(), id => document.materials[id]?.name)
  const primitivesById = Map.groupBy((document.meshes ?? []).flatMap(mesh => mesh.primitives), primitive => primitive.material)
  const embedded = new Map()
  const extensions = new Set(document.extensionsUsed)
  const sink = bundleImages(document, data, budget, { append: true })
  const images = {
    add(key, texture, name, product, issues) {
      const result = sink.add(key, texture, name, product, issues)
      if (result !== undefined && texture.artifact) embedded.set(texture.id, { path: texture.artifact.path, sha256: texture.artifact.sha256 })
      return result
    },
  }
  const context = { images, extensions, signal,
    readTexture: reference => readPackageMaterialTexture(root, sources, reference, signal, defaultSrgb) }
  const issues = new Set()
  const channels = new Set()
  const withBaseColor = new Set()
  let slots = 0
  for (const [name, bindings] of Map.groupBy(assignments, slot => slot.name)) {
    signal?.throwIfAborted()
    const ids = idsByName.get(name)
    const primitives = ids?.length === 1 && primitivesById.get(ids[0])
    if (!name || name.length > 180 || /[\x00-\x1f\x7f]/.test(name) || bindings.length !== 1 || !primitives?.length) {
      issues.add(slotIssue)
      continue
    }
    const { reference } = bindings[0]
    const entry = sources.byGuid.get(reference?.guid)
    const authored = sources.materialSources?.get(reference?.guid)
    const material = entry?.kind === 'material' && authored?.fileID === reference?.fileID && packageLitMaterial(authored)
    if (!material) {
      issues.add(diagnostic + '-material-unavailable')
      continue
    }
    const surface = bundleSurface(material)
    if (!surface?.alphaMode) {
      issues.add(surface?.issue ?? 'unsupported-material-feature')
      continue
    }
    const attributes = Object.fromEntries(Object.entries(primitives[0].attributes ?? {}).filter(([key]) =>
      primitives.every(primitive => primitive.attributes?.[key] !== undefined)))
    const build = material.profile === 'hdrp-lit' ? hdrpPreview : litPreview
    const result = await build({ name, material }, { attributes }, surface, context)
    for (const issue of result.issues) issues.add(issue)
    if (!result.preview) continue
    if (preserveConvertedMaps) retainConvertedMaps(document.materials[ids[0]], result.preview)
    if (result.preview.pbrMetallicRoughness?.baseColorTexture) withBaseColor.add(name)
    document.materials[ids[0]] = result.preview
    for (const primitive of primitives) {
      if (primitive.attributes?.COLOR_0 === undefined) continue
      primitive.attributes._UNITY_COLOR_0 = primitive.attributes.COLOR_0
      delete primitive.attributes.COLOR_0
    }
    for (const channel of result.channels) channels.add(channel)
    slots++
  }
  if (slots) {
    const { binarySize, mapsBytes } = sink.finish()
    if (extensions.size) document.extensionsUsed = [...extensions]
    await writeFile(file.path, encodeGlb(document, sink.buffers, binarySize), { signal })
    budget.remaining -= mapsBytes
  }
  return { bindings: { status: slots ? issues.size ? 'partial' : 'bound' : 'unavailable', slots, channels: [...channels] },
    sources: [...embedded.values()], issues: [...issues], withBaseColor }
}
