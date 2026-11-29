import { verifiedPrefabCollision } from '../../unity/bridge/prefab-collision.mjs'
import { identityRotation, validCollisionShape } from './shapes.mjs'

function toDefold({ type, center: [x, y, z], rotation: [qx, qy, qz, qw], size }) {
  // The Unity FBX Exporter and Blender path reflects X when expressed in glTF world space.
  const center = [-x, y, z]
  const rotation = [qx, -qy, -qz, qw]
  if (type === 'box') return { type, center, rotation, data: size.map(value => value / 2) }
  const [radius, height] = size
  if (type === 'sphere' || height <= radius * 2) return { type: 'sphere', center, rotation: identityRotation, data: [radius] }
  return { type, center, rotation, data: [radius, height - 2 * radius] }
}

export function unityPrefabCollisionShapes(document, physics) {
  const binding = verifiedPrefabCollision(document)
  if (!binding) return { shapes: [], issues: ['collision-unavailable'] }
  const issues = binding.status === 'partial' ? ['collision-partial'] : []
  if (physics !== '3D' && binding.shapes.length) return { shapes: [], issues: [...issues, 'collision-needs-3d'] }
  const shapes = binding.shapes.map(toDefold).filter(validCollisionShape)
  if (shapes.length !== binding.shapes.length && !issues.length) issues.push('collision-partial')
  return { shapes, issues }
}
