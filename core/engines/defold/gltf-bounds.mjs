import { gltfAccessorReader } from './gltf-accessor-reader.mjs'
import { positionBounds } from './gltf-geometry.mjs'

const bounds = values => Array.isArray(values) && values.length === 3 && values.every(Number.isFinite)

export async function prepareDefoldPositionBounds(source, signal) {
  const { document } = source
  const read = gltfAccessorReader(source)
  const visited = new Set()
  let repaired = 0
  for (const mesh of document.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) {
      signal.throwIfAborted()
      const index = primitive.attributes?.POSITION
      if (!Number.isInteger(index) || visited.has(index)) continue
      visited.add(index)
      const accessor = document.accessors?.[index]
      if (!bounds(accessor?.min) || !bounds(accessor?.max)) continue
      const values = await read(index, 'VEC3', [5126])
      if (!values?.length || !values.every(Number.isFinite)) continue
      const { min, max } = positionBounds(values)
      if (min.every((value, axis) => value === Math.fround(accessor.min[axis]) &&
          max[axis] === Math.fround(accessor.max[axis]))) continue
      // Some exporters round the JSON range more coarsely than the stored float coordinates.
      Object.assign(accessor, { min, max })
      repaired++
    }
  }
  return repaired || null
}
