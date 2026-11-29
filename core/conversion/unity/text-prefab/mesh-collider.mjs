import { Matrix3, Vector3 } from 'three'
import { collisionMeshValueLimit, validCollisionMesh, validCollisionVertices } from '../../geometry/collision-mesh.mjs'
import { solidHull } from '../../geometry/solid-hull.mjs'
import { unityField, unityReference } from '../../../materials/unity/yaml.mjs'
import { PrefabInputError } from './documents.mjs'
import { readReferencedTextMesh } from './mesh-source.mjs'

const defaultCooking = '30'
const identity = [0, 0, 0, 1]

export async function textMeshCollider(body, world, root, sources, budget, signal) {
  const convex = unityField(body, 'm_Convex')
  const determinant = world.determinant()
  const reference = unityReference(unityField(body, 'm_Mesh'))
  if (budget < 12 || !['0', '1'].includes(convex) || unityField(body, 'm_CookingOptions') !== defaultCooking ||
      !reference?.guid || !Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) return null
  let mesh
  try {
    mesh = await readReferencedTextMesh(root, sources, reference, signal)
  } catch (error) {
    if (!(error instanceof PrefabInputError)) throw error
    return null
  }
  const position = mesh.channels.get('POSITION')
  const counts = mesh.submeshes.reduce((total, submesh) => total + submesh.count, 0)
  if (position.count > collisionMeshValueLimit || mesh.submeshes.length > 32 || counts > collisionMeshValueLimit ||
      (convex === '0' && counts + 9 > budget)) return null
  return geometry(position.buffer, mesh.submeshes, world, convex === '1', determinant < 0, budget, signal)
}

function geometry(positions, submeshes, world, convex, mirrored, budget, signal) {
  const linear = new Matrix3().setFromMatrix4(world)
  const center = new Vector3().setFromMatrixPosition(world).toArray()
  const lookup = new Map()
  const remapped = new Map()
  const vertices = []
  const indices = []
  const point = new Vector3()
  const firstEdge = new Vector3()
  const secondEdge = new Vector3()
  function vertex(index) {
    if (remapped.has(index)) return remapped.get(index)
    const offset = index * 12
    // The shared mesh reader outputs glTF axes. The collision descriptor uses Unity axes.
    const values = point.set(-positions.readFloatLE(offset), positions.readFloatLE(offset + 4),
      positions.readFloatLE(offset + 8)).applyMatrix3(linear).toArray()
    if (!values.every(value => Number.isFinite(value) && Math.abs(value) <= 1e8)) return -1
    const key = values.join(',')
    if (!lookup.has(key)) {
      lookup.set(key, vertices.length / 3)
      vertices.push(...values)
    }
    const mapped = lookup.get(key)
    remapped.set(index, mapped)
    return mapped
  }
  for (const { buffer } of submeshes) {
    signal.throwIfAborted()
    for (let at = 0; at < buffer.length; at += 12) {
      const a = vertex(buffer.readUInt32LE(at))
      const b = vertex(buffer.readUInt32LE(at + 4))
      const c = vertex(buffer.readUInt32LE(at + 8))
      if (Math.min(a, b, c) < 0) return null
      if (!convex && a !== b && b !== c && a !== c) {
        point.fromArray(vertices, a * 3)
        firstEdge.fromArray(vertices, b * 3).sub(point)
        secondEdge.fromArray(vertices, c * 3).sub(point)
        // Undo the reader's X reflection unless the authored world transform is mirrored.
        if (firstEdge.cross(secondEdge).lengthSq() > 0) indices.push(a, mirrored ? b : c, mirrored ? c : b)
      }
      if (vertices.length + indices.length > budget || (convex && lookup.size > 256)) return null
    }
  }
  if (convex ? !validCollisionVertices(vertices, 4, 256) || !solidHull(vertices) : !validCollisionMesh(vertices, indices)) return null
  return { type: convex ? 'hull' : 'mesh', center, rotation: identity, vertices, ...(!convex && { indices }) }
}
