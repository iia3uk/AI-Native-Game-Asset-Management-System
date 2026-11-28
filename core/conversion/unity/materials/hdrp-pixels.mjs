import { encodePngScanlines } from '../../../files/png.mjs'
import { unit } from './standard-slots.mjs'

export const remapped = (value, [min, max]) => unit(min + (max - min) * value)
const byte = value => Math.round(value * 255)

export function hdrpMask(image, { metallic, smoothness, occlusion }, signal) {
  const { width, height, rowBytes, rows } = image
  const stride = width * 3 + 1
  const scanlines = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    signal?.throwIfAborted()
    let src = y * rowBytes + 1
    let dest = y * stride + 1
    for (let x = 0; x < width; x++, src += 4, dest += 3) {
      scanlines[dest] = byte(remapped(rows[src + 1] / 255, occlusion))
      scanlines[dest + 1] = byte(1 - remapped(rows[src + 3] / 255, smoothness))
      scanlines[dest + 2] = byte(remapped(rows[src] / 255, metallic))
    }
  }
  return encodePngScanlines(width, height, scanlines, { linear: true })
}

export function hdrpAlpha(image, range, tint, signal) {
  const { width, height, rowBytes, rows } = image
  for (let y = 0; y < height; y++) {
    signal?.throwIfAborted()
    for (let at = y * rowBytes + 4, end = (y + 1) * rowBytes; at < end; at += 4) {
      rows[at] = byte(remapped(rows[at] / 255 * tint, range))
    }
  }
  return encodePngScanlines(width, height, rows, { alpha: true, srgb: true })
}
