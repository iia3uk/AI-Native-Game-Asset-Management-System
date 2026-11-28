import { readPngPixels } from '../files/png-rgb.mjs'
import { encodePngScanlines } from '../files/png.mjs'
import { visualFingerprint } from '../catalog/similarity/visual.mjs'
import { thumbnailSize as size } from './thumbnail-input.mjs'

export function renderTexture(bytes) {
  const texture = readPngPixels(bytes)
  if (!texture) throw new Error('Формат или размер PNG не поддерживается для миниатюр.')
  const { width, height, channels, rows, rowBytes } = texture
  const scale = size / Math.max(width, height)
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const left = Math.floor((size - w) / 2)
  const top = Math.floor((size - h) / 2)
  const pixels = Buffer.alloc((size * 3 + 1) * size)
  const alpha = new Uint8Array(size ** 2)
  const gray = channels < 3
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inX = Math.min(width - 1, Math.floor((x + .5) * width / w))
      const inY = Math.min(height - 1, Math.floor((y + .5) * height / h))
      const source = inY * rowBytes + inX * channels + 1
      const target = (top + y) * (size * 3 + 1) + (left + x) * 3 + 1
      const opacity = channels % 2 === 0 ? rows[source + channels - 1] : 255
      alpha[(top + y) * size + left + x] = opacity
      for (let c = 0; c < 3; c++) pixels[target + c] = rows[source + (gray ? 0 : c)]
    }
  }
  const fingerprint = visualFingerprint(pixels, alpha, size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const target = y * (size * 3 + 1) + x * 3 + 1
    const opacity = alpha[y * size + x] / 255
    for (let c = 0; c < 3; c++) pixels[target + c] = Math.round(pixels[target + c] * opacity + 35 * (1 - opacity))
  }
  return { image: encodePngScanlines(size, size, pixels), ...fingerprint }
}
