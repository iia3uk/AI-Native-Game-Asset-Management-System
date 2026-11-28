import { bundleColliders } from '../../unity/bundle/collision-protocol.mjs'
import { identityRotation, validCollisionShape } from './shapes.mjs'

const half = Math.SQRT1_2
const capsuleRotation = [[0, 0, -half, half], identityRotation, [half, 0, 0, half]]

function toDefold({ type, center: [x, y, z], size, direction }) {
  // The UnityFS mesh decoder keeps X and Y and reflects Z.
  const center = [x, y, -z]
  const rotation = identityRotation
  if (type === 'box') return { type, center, rotation, data: size.map(value => value / 2) }
  const [radius, height] = size
  if (type === 'sphere' || height <= radius * 2) return { type: 'sphere', center, rotation, data: [radius] }
  return { type, center, rotation: capsuleRotation[direction], data: [radius, height - 2 * radius] }
}

export function unityCollisionShapes(document, physics) {
  const binding = bundleColliders(document)
  if (!binding) return { shapes: [], issues: ['collision-unavailable'] }
  if (binding.status === 'ambiguous') return { shapes: [], issues: ['collision-ambiguous'] }
  const issues = binding.status === 'partial' ? ['collision-partial'] : []
  if (physics !== '3D' && binding.shapes.length) return { shapes: [], issues: [...issues, 'collision-needs-3d'] }
  const shapes = binding.shapes.map(toDefold).filter(validCollisionShape)
  if (shapes.length !== binding.shapes.length && !issues.length) issues.push('collision-partial')
  return { shapes, issues }
}
