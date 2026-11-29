import { Matrix4 } from 'three'
import { unityCollection } from '../../../../materials/unity/yaml.mjs'
import { requirePrefab } from '../documents.mjs'
import { coordinateLimit } from '../vertex-layout.mjs'

export const skinLayout = 'unity-prefab-skin-layout'
export const skinReference = 'unity-prefab-skin-reference'
const sign = [-1, 1, 1, 1]
const numeric = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i

function inverseBinds(body) {
  const rows = unityCollection(body, 'm_BindPose').trimEnd().split(/\r?\n/)
  const count = rows.length / 16
  requirePrefab(Number.isInteger(count) && count >= 1 && count <= 256, skinLayout)
  const bytes = Buffer.allocUnsafe(count * 64)
  for (let at = 0; at < rows.length; at += 16) {
    const matrix = new Matrix4()
    const values = matrix.elements
    for (let i = 0; i < 16; i++) {
      const row = Math.floor(i / 4)
      const column = i % 4
      const prefix = (i ? '    ' : '  - ') + 'e' + row + column + ': '
      const line = rows[at + i]
      const input = line.slice(prefix.length)
      const value = Number(input)
      requirePrefab(line.startsWith(prefix) && numeric.test(input) && Math.abs(value) <= coordinateLimit, skinLayout)
      values[column * 4 + row] = sign[row] * sign[column] * value
    }
    requirePrefab(values[3] === 0 && values[7] === 0 && values[11] === 0 && values[15] === 1 &&
      Math.abs(matrix.determinant()) >= 1e-12, skinLayout)
    for (let i = 0; i < 16; i++) bytes.writeFloatLE(values[i], at * 4 + i * 4)
  }
  return { buffer: bytes, count, componentType: 5126, type: 'MAT4' }
}

function stream(raw, { start, stride, offset, width, format }, vertex, component, weights) {
  const at = start + stride * vertex + offset + width * component
  if (weights) {
    if (format === 0) return raw.readFloatLE(at)
    return width === 1 ? raw[at] / 255 : raw.readUInt16LE(at) / 65535
  }
  if (width === 1) return raw[at]
  return width === 2 ? raw.readUInt16LE(at) : raw.readUInt32LE(at)
}

export function readTextSkin(body, layout, signal) {
  const { raw, count, channels } = layout
  const weights = channels.get(12)
  const joints = channels.get(13)
  const inverseBindMatrices = inverseBinds(body)
  requirePrefab(weights && joints && weights.dimension === joints.dimension &&
    [0, 2, 4].includes(weights.format) && [6, 8, 10].includes(joints.format), skinLayout)
  const indices = Buffer.alloc(count * 8)
  const influence = Buffer.alloc(count * 16)
  for (let vertex = 0; vertex < count; vertex++) {
    if ((vertex & 1023) === 0) signal.throwIfAborted()
    const seen = new Set()
    const values = []
    let total = 0
    for (let i = 0; i < joints.dimension; i++) {
      const weight = stream(raw, weights, vertex, i, true)
      requirePrefab(Number.isFinite(weight) && weight >= 0 && weight <= 1, skinLayout)
      if (weight === 0) continue
      const joint = stream(raw, joints, vertex, i, false)
      requirePrefab(joint < inverseBindMatrices.count && !seen.has(joint), skinReference)
      seen.add(joint)
      total += weight
      values.push({ joint, weight })
    }
    requirePrefab(values.length && Math.abs(total - 1) <= 0.02, skinLayout)
    for (const [i, { joint, weight }] of values.entries()) {
      indices.writeUInt16LE(joint, vertex * 8 + i * 2)
      influence.writeFloatLE(weight / total, vertex * 16 + i * 4)
    }
  }
  return { inverseBindMatrices, attributes: [
    ['JOINTS_0', { buffer: indices, count, componentType: 5123, type: 'VEC4' }],
    ['WEIGHTS_0', { buffer: influence, count, componentType: 5126, type: 'VEC4' }],
  ] }
}
