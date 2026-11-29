import { readPngRgb } from '../../../files/png-rgb.mjs'
import { bundleImage } from './bundle-image.mjs'
import { bundleTarget } from './bundle-material.mjs'

const transformName = 'KHR_texture_transform'
const strengthName = 'KHR_materials_emissive_strength'
export const specularName = 'KHR_materials_specular'
export const packedNormal = new Set(['dxt5', 'bc5', 'rgb-normal'])
export const decodedAlpha = new Set(['rgba32', 'dxt5', 'bc7'])
export const linearColor = value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4

export function emissiveFactor(preview, rgb, extensions) {
  const color = (rgb ?? [0, 0, 0]).slice(0, 3).map(value => Math.max(0, value))
  const strength = Math.max(1, ...color)
  if (strength > 1) {
    extensions.add(strengthName)
    preview.extensions = { ...preview.extensions, [strengthName]: { emissiveStrength: strength } }
  }
  preview.emissiveFactor = color.map(value => value / strength)
}

export function bundleTextureBindings(source, primitive, { output, objects, readTexture, images, extensions, signal }, issues, channels) {
  const slots = new Map(source.material.textures.map(slot => [slot.property, slot]))
  async function load(property, colorSpace, formats, pixels, required = false, uv = 0, pixelLimit = Infinity) {
    const slot = slots.get(property)
    if (!slot) {
      if (required) issues.add('texture-reference-missing')
      return null
    }
    if (primitive.attributes?.['TEXCOORD_' + uv] === undefined) {
      issues.add('mesh-uv-missing')
      return null
    }
    const texture = readTexture ? await readTexture(slot.texture) : bundleTarget(objects, source.member, slot.texture, 28)
    if (!texture) {
      issues.add('texture-reference-missing')
      return null
    }
    const colorSpaces = Array.isArray(colorSpace) ? colorSpace : [colorSpace]
    if (!colorSpaces.includes(texture.textureColorSpace) || formats && !formats.has(texture.textureEncoding)) {
      issues.add('texture-format-unsupported')
      return null
    }
    if (pixels && texture.width * texture.height > pixelLimit) {
      issues.add('texture-budget')
      return null
    }
    const bytes = texture.bytes ?? await bundleImage(output, texture, signal)
    const image = pixels && bytes ? (texture.readPixels ?? readPngRgb)(bytes, signal) : null
    if (!bytes || (pixels && (image?.width !== texture.width || image?.height !== texture.height || image?.channels !== 4))) {
      issues.add('texture-image-unavailable')
      return null
    }
    return { texture, bytes, image }
  }

  function add(key, bytes, texture, channel, transform, uv = 0) {
    const name = key === texture.id ? texture.name : texture.name + ' ' + channel
    const index = images.add(key, texture, name, bytes, issues)
    if (index === undefined) return undefined
    channels.push(channel)
    const info = { index, ...(uv && { texCoord: uv }) }
    if (transform) {
      const [sx, sy] = transform.scale
      const [ox, oy] = transform.offset
      if (sx !== 1 || sy !== 1 || ox !== 0 || oy !== 0) {
        info.extensions = { [transformName]: { scale: [sx, sy], offset: [ox, 1 - sy - oy] } }
        extensions.add(transformName)
      }
    }
    return info
  }
  return { slots, load, add }
}
