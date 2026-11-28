import { createHash } from 'node:crypto'

const grid = 12
export const descriptorBytes = grid * grid * 4

// Each cell stores occupied area and premultiplied RGB over a transparent background.
export function visualFingerprint(pixels, alpha, size) {
  const totals = new Float64Array(descriptorBytes)
  const counts = new Uint16Array(grid * grid)
  const rendered = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const pixel = y * size + x
      const cell = Math.floor(y * grid / size) * grid + Math.floor(x * grid / size)
      const offset = y * (size * 3 + 1) + x * 3 + 1
      const opacity = alpha[pixel]
      counts[cell]++
      totals[cell * 4] += opacity
      rendered[pixel * 4] = opacity
      for (let channel = 0; channel < 3; channel++) {
        const value = Math.round(pixels[offset + channel] * opacity / 255)
        totals[cell * 4 + channel + 1] += value
        rendered[pixel * 4 + channel + 1] = value
      }
    }
  }
  return {
    visualHash: createHash('sha256').update(rendered).digest('hex'),
    descriptor: Buffer.from(totals.map((total, i) => Math.round(total / counts[Math.floor(i / 4)]))),
  }
}

export function visualDistance(left, right) {
  let coverage = 0
  let color = 0
  let foreground = 0
  for (let i = 0; i < descriptorBytes; i += 4) {
    coverage += Math.abs(left[i] - right[i])
    foreground += Math.max(left[i], right[i])
    color += Math.abs(left[i + 1] - right[i + 1]) + Math.abs(left[i + 2] - right[i + 2]) +
      Math.abs(left[i + 3] - right[i + 3])
  }
  return foreground ? (3 * coverage + color) / (6 * foreground) : 0
}
