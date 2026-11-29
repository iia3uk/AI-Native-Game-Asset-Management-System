import * as THREE from 'three'
import { hasTextureImage } from './texture-image.js'
import { copyTextureMapping } from './textures.js'

export function binaryVertexMask(color) {
  if (color?.itemSize !== 4 || !color.count) return false
  let black = false
  for (let i = 0; i < color.count; i++) {
    const x = color.getX(i)
    if ((x !== 0 && x !== 1) || x !== color.getY(i) || x !== color.getZ(i) || x !== color.getW(i)) return false
    if (x === 0) black = true
  }
  return black
}

function discardInvalidTangents(geometry) {
  const tangent = geometry.getAttribute('tangent')
  if (!tangent) return
  for (let i = 0; i < tangent.count; i++) {
    const x = tangent.getX(i)
    const y = tangent.getY(i)
    const z = tangent.getZ(i)
    const lengthSquared = x * x + y * y + z * z
    if (!Number.isFinite(lengthSquared) || lengthSquared <= 1e-12 || Math.abs(tangent.getW(i)) !== 1) {
      // Three.js can derive the tangent frame from UVs when the export has no usable tangents.
      geometry.deleteAttribute('tangent')
      return
    }
  }
}

export async function attachViewerMaps(material, binding, color, loadTexture, meshes) {
  const maps = [
    ['normalMap', binding.normalUrl, THREE.NoColorSpace],
    ['emissiveMap', binding.emissiveUrl, THREE.SRGBColorSpace],
  ]
  await Promise.all(maps.map(async ([name, url, space]) => {
    if (!url || !(name in material) || hasTextureImage(material[name])) return
    const map = await loadTexture(url).catch(() => null)
    if (!map) return
    copyTextureMapping(map, color)
    map.colorSpace = space
    if (name === 'normalMap') {
      for (const mesh of meshes) discardInvalidTangents(mesh.geometry)
    }
    material[name] = map
    if (name === 'emissiveMap') {
      material.emissive.setHex(0xffffff)
      material.emissiveIntensity = binding.emissiveIntensity
    }
    map.needsUpdate = true
  }))
}

const transfer = new THREE.Color()
const linear = Float32Array.from({ length: 256 }, (_, i) => transfer.setScalar(i / 255).convertSRGBToLinear().r)
const srgb = Uint8Array.from({ length: 4097 }, (_, i) =>
  Math.round(255 * transfer.setScalar(i / 4096).convertLinearToSRGB().r))

function tintFoliage(ctx, width, height, { branch, leaf }) {
  const pixels = ctx.getImageData(0, 0, width, height)
  const data = pixels.data
  for (let i = 0; i < data.length; i += 4) {
    const green = linear[data[i + 1]]
    const bark = linear[data[i]] * (1 - green)
    const leaves = green * green
    for (let channel = 0; channel < 3; channel++) {
      const value = bark * branch[channel] + leaves * leaf[channel]
      data[i + channel] = srgb[Math.min(4096, Math.round(value * 4096))]
    }
  }
  ctx.putImageData(pixels, 0, 0)
}

export function combineCutout(color, embedded, foliage) {
  const image = color.image
  const mask = embedded.image
  const { width, height } = mask ?? {}
  if (!(width > 0 && height > 0) || width > 4096 || height > 4096 ||
      !(image?.width > 0 && image?.height > 0) || image.width > 4096 || image.height > 4096) return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(image, 0, 0, width, height)
  if (foliage) tintFoliage(ctx, width, height, foliage)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(mask, 0, 0, width, height)
  const texture = new THREE.CanvasTexture(canvas)
  copyTextureMapping(texture, embedded)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
