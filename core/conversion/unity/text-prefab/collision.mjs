import { Matrix4, Quaternion, Vector3 } from 'three'
import { unityCollection, unityField } from '../../../materials/unity/yaml.mjs'
import { collisionMeshValueLimit } from '../../geometry/collision-mesh.mjs'
import { localId, vector3 } from './documents.mjs'
import { textMeshCollider } from './mesh-collider.mjs'

const up = new Vector3(0, 1, 0)
const axis = [new Vector3(1, 0, 0), up, new Vector3(0, 0, 1)]
const identity = [0, 0, 0, 1]

function solid(body, layer) {
  return layer === '0' && unityField(body, 'm_Enabled') === '1' && unityField(body, 'm_IsTrigger') === '0' &&
    localId(unityField(body, 'm_Material')) === '0' &&
    !['m_IncludeLayers', 'm_ExcludeLayers'].some(key => /^    m_Bits: (?!0\r?$)\d+/m.test(unityCollection(body, key)))
}

function solidShape(collider, world) {
  const { body, type } = collider
  const center = vector3(body, 'm_Center')
  if (!center) return null
  const xyz = axis.map((_, i) => new Vector3().setFromMatrixColumn(world, i))
  const scale = xyz.map(vector => vector.length())
  if (Math.min(...scale) <= 1e-6) return null
  xyz.forEach((vector, index) => vector.divideScalar(scale[index]))
  const [x, y, z] = xyz
  if (Math.abs(x.dot(y)) > 1e-5 || Math.abs(x.dot(z)) > 1e-5 || Math.abs(y.dot(z)) > 1e-5 ||
      x.clone().cross(y).dot(z) < 0.99999) return null
  const location = new Vector3(...center).applyMatrix4(world).toArray()
  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)).normalize()
  if (type === '65') {
    const size = vector3(body, 'm_Size')
    return size?.every(value => value > 1e-6) ? { type: 'box', center: location,
      rotation: rotation.toArray(), size: size.map((value, i) => value * scale[i]) } : null
  }
  if (!scale.every(value => Math.abs(value - scale[0]) <= scale[0] * 1e-5)) return null
  const radius = Number(unityField(body, 'm_Radius'))
  if (!(radius > 1e-6 && Number.isFinite(radius))) return null
  if (type === '135') return { type: 'sphere', center: location, rotation: identity, size: [radius * scale[0]] }
  const height = Number(unityField(body, 'm_Height'))
  const direction = unityField(body, 'm_Direction')
  if (type !== '136' || !['0', '1', '2'].includes(direction) || !Number.isFinite(height) || height <= 1e-6) return null
  rotation.multiply(new Quaternion().setFromUnitVectors(up, axis[Number(direction)]))
  return { type: 'capsule', center: location, rotation: rotation.toArray(), size: [radius * scale[0], height * scale[0]] }
}

export async function staticPrefabCollision(nodes, { root, sources, meshBudget, signal }) {
  const world = []
  const shapes = []
  let budget = Math.min(meshBudget.remaining, collisionMeshValueLimit)
  let meshCount = 0
  let partial = false
  for (const node of nodes) {
    const transform = new Matrix4().compose(new Vector3(...node.translation),
      new Quaternion(...node.rotation), new Vector3(...node.scale))
    if (node.parentIndex !== null) transform.premultiply(world[node.parentIndex])
    world.push(transform)
    if (!node.active) continue
    for (const collider of node.colliders) {
      if (unityField(collider.body, 'm_Enabled') === '0') continue
      let shape
      if (shapes.length < 64 && solid(collider.body, node.layer)) {
        shape = collider.type === '64' ? ++meshCount <= 64 &&
          await textMeshCollider(collider.body, transform, root, sources, budget, signal) : solidShape(collider, transform)
      }
      if (shape && [...shape.center, ...(shape.size ?? [])].every(value => Number.isFinite(value) && Math.abs(value) <= 1e8) &&
          (shape.size?.every(value => value >= 1e-6) ?? true)) {
        const values = (shape.vertices?.length ?? 0) + (shape.indices?.length ?? 0)
        budget -= values
        meshBudget.remaining -= values
        shapes.push(shape)
      } else partial = true
    }
  }
  return { status: partial ? 'partial' : shapes.length ? 'linked' : 'none', shapes }
}
