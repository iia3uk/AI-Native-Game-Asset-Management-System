import { Vector3 } from 'three'

export function solidHull(values) {
  const first = new Vector3().fromArray(values)
  const edge = new Vector3()
  const offset = new Vector3()
  const normal = new Vector3()
  for (let index = 3; index < values.length; index += 3) {
    edge.fromArray(values, index).sub(first)
    if (edge.lengthSq() > 1e-14) break
  }
  for (let index = 3; index < values.length; index += 3) {
    offset.fromArray(values, index).sub(first)
    normal.crossVectors(edge, offset)
    if (normal.lengthSq() > 1e-28) break
  }
  if (normal.lengthSq() <= 1e-28) return false
  normal.normalize()
  for (let index = 3; index < values.length; index += 3) {
    if (Math.abs(normal.dot(offset.fromArray(values, index).sub(first))) > 1e-7) return true
  }
  return false
}
