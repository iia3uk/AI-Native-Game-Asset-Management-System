import { verifiedPrefabCollision } from '../../unity/bridge/prefab-collision.mjs'
import { supportsDefoldCollisionMesh } from '../build-target.mjs'
import { identityRotation, validCollisionShape, valueLimit } from './shapes.mjs'
import { solidHull } from '../../../conversion/geometry/solid-hull.mjs'

function toDefold({ type, center: [x, y, z], rotation: [qx, qy, qz, qw], size, vertices, indices }) {
  // The Unity FBX Exporter and Blender path reflects X when expressed in glTF world space.
  const center = [-x, y, z]
  const rotation = [qx, -qy, -qz, qw]
  if (type === 'hull' || type === 'mesh') {
    const data = vertices.map((value, index) => index % 3 === 0 ? -value : value)
    if (type === 'hull') return solidHull(data) ? { type, center, rotation, data } : null
    const winding = indices.map((value, index) => index % 3 === 0 ? value : indices[index + (index % 3 === 1 ? 1 : -1)])
    return { type, center, rotation, data, indices: winding }
  }
  if (type === 'box') return { type, center, rotation, data: size.map(value => value / 2) }
  const [radius, height] = size
  if (type === 'sphere' || height <= radius * 2) return { type: 'sphere', center, rotation: identityRotation, data: [radius] }
  return { type, center, rotation, data: [radius, height - 2 * radius] }
}

export function unityPrefabCollisionShapes(document, physics, version) {
  const binding = verifiedPrefabCollision(document)
  if (!binding) return { shapes: [], issues: ['collision-unavailable'] }
  const issues = new Set(binding.status === 'partial' ? ['collision-partial'] : [])
  if (physics !== '3D' && binding.shapes.length) return { shapes: [], issues: [...issues, 'collision-needs-3d'] }
  const shapes = []
  let values = 0
  for (const source of binding.shapes) {
    if (source.type === 'mesh' && version && !supportsDefoldCollisionMesh(version)) {
      issues.add('collision-needs-defold-mesh')
      continue
    }
    const shape = toDefold(source)
    const embedded = shape?.type === 'mesh' ? 0 : shape?.data.length
    if (!validCollisionShape(shape) || values + embedded > valueLimit) {
      issues.add('collision-partial')
      continue
    }
    values += embedded
    shapes.push(shape)
  }
  return { shapes, issues: [...issues] }
}
