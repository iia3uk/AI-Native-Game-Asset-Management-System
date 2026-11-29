import { encodeGlb } from '../../../conversion/glb.mjs'

export const collisionMeshName = 'Collision'

export function collisionMeshGlb({ data, indices }) {
  const positionBuffer = Buffer.alloc(data.length * 4)
  const indexBuffer = Buffer.alloc(indices.length * 4)
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (const [index, value] of data.entries()) {
    const axis = index % 3
    const point = Math.fround(value)
    positionBuffer.writeFloatLE(point, index * 4)
    min[axis] = Math.min(min[axis], point)
    max[axis] = Math.max(max[axis], point)
  }
  for (const [index, vertex] of indices.entries()) indexBuffer.writeUInt32LE(vertex, index * 4)
  const byteLength = positionBuffer.length + indexBuffer.length
  const document = {
    asset: { version: '2.0' },
    scenes: [{ nodes: [0] }], scene: 0,
    nodes: [{ name: collisionMeshName, mesh: 0 }],
    meshes: [{ name: collisionMeshName, primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, type: 'VEC3', componentType: 5126, count: data.length / 3, min, max },
      { bufferView: 1, type: 'SCALAR', componentType: 5125, count: indices.length,
        min: [Math.min(...indices)], max: [Math.max(...indices)] },
    ],
    buffers: [{ byteLength }],
    bufferViews: [
      { buffer: 0, byteLength: positionBuffer.length, target: 34962 },
      { buffer: 0, byteOffset: positionBuffer.length, byteLength: indexBuffer.length, target: 34963 },
    ],
  }
  return encodeGlb(document, [positionBuffer, indexBuffer], byteLength)
}
