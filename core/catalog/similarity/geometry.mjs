import { createHash } from 'node:crypto'

export function geometryFingerprint(meshes) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  let count = 0
  for (const mesh of meshes) {
    count += mesh.count
    for (let i = 0; i < mesh.count * 3; i++) {
      const offset = vertexOffset(mesh, i)
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis], mesh.vertices[offset + axis])
        max[axis] = Math.max(max[axis], mesh.vertices[offset + axis])
      }
    }
  }
  const span = Math.max(...max.map((value, axis) => value - min[axis]))
  if (!count || !Number.isFinite(span) || span <= 0) return null

  const faces = new Array(count)
  let next = 0
  for (const mesh of meshes) {
    for (let face = 0; face < mesh.count; face++) {
      const vertices = []
      for (let corner = 0; corner < 3; corner++) {
        const offset = vertexOffset(mesh, face * 3 + corner)
        vertices.push(min.map((origin, axis) =>
          Math.round((mesh.vertices[offset + axis] - origin) / span * 100_000)).join(','))
      }
      faces[next++] = vertices.sort().join('|')
    }
  }
  const hash = createHash('sha256')
  for (const face of faces.sort()) hash.update(face + '\n')
  return hash.digest('hex')
}

function vertexOffset({ vertices, index }, i) {
  const offset = (index ? index.getX(i) : i) * 3
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= vertices.length) {
    throw new Error('Индекс вершины выходит за границы геометрии.')
  }
  return offset
}
