import { Euler, Quaternion, Vector3 } from 'three'
import { collisionRotation, collisionVector, identityRotation, shapeLimit, validCollisionShape, valueLimit } from './shapes.mjs'

const radians = Math.PI / 180
const unit = 0.01
const physicalModes = new Set(['QueryAndPhysics', 'PhysicsOnly'])
const positive = value => Number.isFinite(value) && value >= 1e-6 && value <= 1e8
const gltfAxes = ([x, y, z], scale = 1) => [x * scale, z * scale, y * scale]
const hasUnitScale = scale => collisionVector(scale) && scale.every(value => value === 1)

function primitiveRotation(rotation) {
  const [pitch, yaw, roll] = rotation
  const { x, y, z, w } = new Quaternion().setFromEuler(new Euler(-roll * radians, -pitch * radians, yaw * radians, 'ZYX'))
  // Reflect the quaternion's axial vector when swapping Unreal Y and Z.
  return [-x, -z, -y, w]
}

function solidHull(points) {
  const first = points[0]
  const edge = new Vector3()
  for (const second of points) {
    edge.subVectors(second, first)
    if (edge.lengthSq() > 1e-14) break
  }
  const offset = new Vector3()
  const normal = new Vector3()
  for (const third of points) {
    offset.subVectors(third, first)
    normal.crossVectors(edge, offset)
    if (normal.lengthSq() > 1e-28) break
  }
  if (normal.lengthSq() <= 1e-28) return false
  normal.normalize()
  return points.some(point => Math.abs(normal.dot(offset.subVectors(point, first))) > 1e-7)
}

function convex(shape) {
  const { vertices, transform } = shape
  if (!Array.isArray(vertices) || vertices.length < 4 || vertices.length > 256 ||
      !vertices.every(vertex => collisionVector(vertex)) || !collisionRotation(transform?.rotation) ||
      !collisionVector(transform.translation) || !collisionVector(transform.scale) ||
      !transform.scale.every(value => Math.abs(value) >= 1e-6 && Math.abs(value) <= 1e4)) return null
  const rotation = new Quaternion(...transform.rotation).normalize()
  const scale = new Vector3(...transform.scale)
  const points = vertices.map(vertex => new Vector3(...vertex).multiply(scale).applyQuaternion(rotation).multiplyScalar(unit))
  if (!solidHull(points)) return null
  const data = points.flatMap(({ x, y, z }) => [x, z, y])
  return { type: 'hull', center: gltfAxes(transform.translation, unit), rotation: identityRotation, data }
}

function convertShape(shape) {
  const { type, center, dimensions, radius, length, rotation } = shape
  if (type === 'convex') return convex(shape)
  if (!collisionVector(center)) return null
  const position = gltfAxes(center, unit)
  if ((type === 'sphere' || type === 'capsule' && length === 0) && positive(radius)) {
    return { type: 'sphere', center: position, rotation: identityRotation, data: [radius * unit] }
  }
  if (!collisionVector(rotation)) return null
  const base = { type, center: position, rotation: primitiveRotation(rotation) }
  if (type === 'box' && collisionVector(dimensions) && dimensions.every(positive)) {
    return { ...base, data: gltfAxes(dimensions, unit / 2) }
  }
  if (type === 'capsule' && positive(radius) && positive(length)) {
    return { ...base, data: [radius * unit, length * unit] }
  }
  return null
}

export function unrealCollisionShapes(document, physics) {
  const shapes = []
  const issues = new Set()
  if (physics !== '3D') return { shapes, issues: ['collision-needs-3d'] }
  if (!Array.isArray(document.shapes) || document.shapes.length > shapeLimit ||
      !Array.isArray(document.omitted) || !collisionVector(document.buildScale) ||
      (document.traceMode != null && typeof document.traceMode !== 'string')) {
    return { shapes, issues: ['collision-unavailable'] }
  }
  if (document.traceMode?.split('::').at(-1) === 'CTF_UseComplexAsSimple' || !hasUnitScale(document.buildScale)) {
    return { shapes, issues: ['collision-source-settings'] }
  }
  if (document.omitted.length) issues.add('collision-partial')
  let used = 0
  for (const source of document.shapes) {
    if (!source || typeof source !== 'object') {
      issues.add('collision-partial')
      continue
    }
    if (source.collisionEnabled != null && (typeof source.collisionEnabled !== 'string' ||
        !physicalModes.has(source.collisionEnabled.split('::').at(-1)))) {
      issues.add('collision-source-settings')
      continue
    }
    const shape = convertShape(source)
    if (!validCollisionShape(shape) || used + shape.data.length > valueLimit) {
      issues.add('collision-partial')
      continue
    }
    used += shape.data.length
    shapes.push(shape)
  }
  return { shapes, issues: [...issues] }
}
