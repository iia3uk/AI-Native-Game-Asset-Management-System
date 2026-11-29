import { IndexInputError } from '../../../index/index-errors.mjs'
import { collisionMeshValueLimit, validCollisionMesh } from '../../../conversion/geometry/collision-mesh.mjs'
import { collisionMeshName } from './mesh.mjs'

export const shapeLimit = 128
export const valueLimit = 4096
export const identityRotation = [0, 0, 0, 1]
const types = new Map([['box', 'TYPE_BOX'], ['sphere', 'TYPE_SPHERE'], ['capsule', 'TYPE_CAPSULE'],
  ['hull', 'TYPE_HULL'], ['mesh', 'TYPE_MESH']])
const axes = ['x', 'y', 'z', 'w']
const fields = values => values.map((value, axis) => axes[axis] + ': ' + value).join(' ')
const dimension = value => Number.isFinite(value) && value >= 1e-7 && value <= 1e8

export function collisionVector(value, length = 3) {
  return Array.isArray(value) && value.length === length &&
    value.every(component => Number.isFinite(component) && Math.abs(component) <= 1e8)
}

export function collisionRotation(value) {
  return collisionVector(value, 4) && Math.abs(Math.hypot(...value) - 1) <= 0.001
}

export function validCollisionShape(shape) {
  if (!shape || !collisionVector(shape.center) || !collisionRotation(shape.rotation) || !Array.isArray(shape.data)) return false
  const { type, data } = shape
  if (type === 'mesh') return validCollisionMesh(data, shape.indices)
  if (type === 'hull') return data.length >= 12 && data.length <= 768 &&
    data.length % 3 === 0 && collisionVector(data, data.length)
  const count = type === 'box' ? 3 : type === 'sphere' ? 1 : type === 'capsule' ? 2 : 0
  return count > 0 && data.length === count && data.every(dimension)
}

export function validCollisionShapes(shapes) {
  return Array.isArray(shapes) && shapes.length > 0 && shapes.length <= shapeLimit &&
    shapes.every(validCollisionShape) &&
    shapes.reduce((sum, shape) => sum + (shape.type === 'mesh' ? 0 : shape.data.length), 0) <= valueLimit &&
    shapes.reduce((sum, shape) => sum + (shape.type === 'mesh' ? shape.data.length + shape.indices.length : 0), 0) <=
      collisionMeshValueLimit
}

export function collisionObjectText(shapes, meshScenes = new Map()) {
  if (!validCollisionShapes(shapes)) throw new IndexInputError('Некорректные формы коллизии Defold.')
  const descriptors = []
  const data = []
  for (const [index, shape] of shapes.entries()) {
    const { type, center, rotation } = shape
    const mesh = type === 'mesh' && meshScenes.get(index)
    if (type === 'mesh' && !mesh) throw new IndexInputError('Отсутствует сетка коллизии Defold.')
    descriptors.push('  shapes { id: "shape_' + (index + 1) + '" shape_type: ' + types.get(type) +
      ' position { ' + fields(center) + ' } rotation { ' + fields(rotation) + ' } index: ' + data.length +
      ' count: ' + (mesh ? 0 : shape.data.length) + (mesh ?
        ' mesh_scene: ' + mesh + ' mesh_name: ' + JSON.stringify(collisionMeshName) : '') + ' }')
    if (!mesh) data.push(...shape.data)
  }
  return 'type: COLLISION_OBJECT_TYPE_STATIC\nmass: 0\nfriction: 0.5\nrestitution: 0\n' +
    'group: "asset"\nmask: "actor"\nembedded_collision_shape {\n' + descriptors.join('\n') +
    '\n  ' + data.map(value => 'data: ' + value).join(' ') + '\n}\n'
}
