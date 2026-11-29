import { Vector3 } from 'three'
import { gltfAccessorReader } from './gltf-accessor-reader.mjs'
import { geometryFor, perpendicularTangent, repairedNormals, repairedTangents, unitTangent, unitVector } from './gltf-geometry.mjs'

export async function prepareDefoldVectors(source, append, signal) {
  const read = gltfAccessorReader(source)
  const normal = new Vector3()
  const tangent = new Vector3()
  let primitives = 0
  let vertices = 0
  let normalAccessors = 0
  for (const mesh of source.document.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) {
      signal.throwIfAborted()
      const { attributes } = primitive
      if (!attributes) continue
      const normals = await read(attributes.NORMAL, 'VEC3', [5126])
      const invalidNormals = normals && normals.some((_, i) => i % 3 === 0 && !unitVector(normals, i))
      const original = await read(attributes.TANGENT, 'VEC4', [5126])
      const invalidTangents = original && original.some((_, i) => i % 4 === 0 && !unitTangent(original, i))
      if (!invalidNormals && !invalidTangents) continue
      const positions = await read(attributes.POSITION, 'VEC3', [5126])
      const geometry = positions && positions.every(Number.isFinite) && await geometryFor(read, primitive, positions)
      const count = original?.length / 4
      let generated
      let fixedNormals
      if (geometry) {
        try {
          if (invalidNormals) fixedNormals = repairedNormals(geometry, normals)
          if (invalidTangents && positions.length === count * 3 && (fixedNormals || normals?.every(Number.isFinite))) {
            generated = await repairedTangents(read, geometry, attributes, fixedNormals ?? normals, original, count)
          }
        }
        finally { geometry.dispose() }
      }
      if (fixedNormals) {
        const bytes = Buffer.allocUnsafe(fixedNormals.length * 4)
        for (const [i, value] of fixedNormals.entries()) bytes.writeFloatLE(value, i * 4)
        attributes.NORMAL = append({ bytes, componentType: 5126, type: 'VEC3', count: fixedNormals.length / 3 }, 34962)
        normalAccessors++
      }
      if (!invalidTangents) continue
      const bytes = Buffer.allocUnsafe(original.length * 4)
      for (let i = 0; i < original.length; i += 4) {
        if (unitTangent(original, i)) {
          for (let part = 0; part < 4; part++) bytes.writeFloatLE(original[i + part], (i + part) * 4)
          continue
        }
        vertices++
        const fromUV = generated && unitTangent(generated, i)
        if (fromUV) {
          tangent.fromArray(generated, i)
        } else {
          const offset = i / 4 * 3
          normal.set(0, 1, 0)
          const basis = fixedNormals ?? normals
          if (basis?.length === count * 3) {
            normal.fromArray(basis, offset)
            if (!Number.isFinite(normal.lengthSq())) normal.set(0, 1, 0)
          }
          perpendicularTangent(normal, tangent)
        }
        const sign = Math.sign(fromUV ? generated[i + 3] : original[i + 3]) === -1 ? -1 : 1
        bytes.writeFloatLE(tangent.x, i * 4)
        bytes.writeFloatLE(tangent.y, (i + 1) * 4)
        bytes.writeFloatLE(tangent.z, (i + 2) * 4)
        bytes.writeFloatLE(sign, (i + 3) * 4)
      }
      attributes.TANGENT = append({ bytes, componentType: 5126, type: 'VEC4', count }, 34962)
      primitives++
    }
  }
  return { tangentVectors: primitives ? { primitives, vertices } : null, normalAccessors: normalAccessors || null }
}
