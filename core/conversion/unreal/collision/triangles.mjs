import { validCollisionMesh } from '../../geometry/collision-mesh.mjs'
import { physxMeshSource } from '../../../engines/unreal/collision/physx.mjs'

export function unrealCollisionTriangles(shape) {
  if (shape?.type !== 'mesh' || shape.source !== physxMeshSource || !validCollisionMesh(shape.vertices, shape.indices))
    return null
  const points = []
  for (let at = 0; at < shape.vertices.length; at += 3) {
    const x = shape.vertices[at] / 100
    const y = shape.vertices[at + 2] / 100
    const z = shape.vertices[at + 1] / 100
    points.push([x, y, z])
  }
  const indices = []
  for (let at = 0; at < shape.indices.length; at += 3) {
    indices.push(shape.indices[at], shape.indices[at + 2], shape.indices[at + 1])
  }
  return { points, indices }
}
