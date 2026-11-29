import { posix } from 'node:path'
import { branchColors, branchGraph } from './preview-foliage.mjs'

const colorSuffix = /[_. -]+(?:base[ _-]?colou?r|albedo|diffuse|colou?r|d)$/i
const dataSuffix = /[_. -]+(?:alpha|mask|normal|nrm|n|height|roughness|metallic|ao|ambientocclusion|emissive|orm|rma)(?:_copy)?$/i

export function previewStreamingColor(description, textures, parent) {
  const mask = description.opacityMask?.sourcePath
  const cutout = typeof mask === 'string' && description.opacityMask?.texCoord === 0 &&
    description.surface?.mask?.path === mask && description.surface?.blend === 'BLEND_Masked' &&
    Array.isArray(description.limitations) && description.limitations.includes('unreal-opacity-mask-neutral-color')
  if ((!cutout && description.surface?.blend !== 'BLEND_Opaque') ||
      !Array.isArray(description.textureStreaming) || description.textureStreaming.length > 256) return null
  const foliage = cutout && branchColors(description, parent)
  if (cutout && parent?.hash === branchGraph && !foliage) return null
  const candidates = new Map()
  for (const row of description.textureStreaming) {
    const { path, uvChannel, samplingScale } = row ?? {}
    if (typeof path !== 'string' || path === mask || uvChannel !== 0 || samplingScale !== 1) continue
    const name = posix.basename(path)
    const image = textures.get(path)
    if (image?.sampling?.srgb !== true || image.sampling.compression !== 'TC_Default' ||
        (foliage ? dataSuffix.test(name) : !colorSuffix.test(name))) continue
    candidates.set(path, image.file)
  }
  if (candidates.size !== 1) return null
  return { file: candidates.values().next().value, cutout, ...(foliage && { foliage }) }
}
