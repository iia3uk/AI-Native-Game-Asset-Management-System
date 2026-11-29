import { encodeGlb } from '../glb.mjs'
import { meshBuffer } from './gltf-buffer.mjs'

const clippedName = value => String(value ?? '').slice(0, 200)

export function staticMeshPreview(data, name) {
  const { positions, normals, uvs, indices, sections, bounds } = data
  const vertices = positions.length / 3
  if (!vertices || vertices > 750_000 || !indices.length || indices.length > 2_250_000 ||
      uvs.length !== vertices * 2 || normals && (normals.length !== positions.length || !normals.every(Number.isFinite)) ||
      !positions.every(Number.isFinite) ||
      !uvs.every(Number.isFinite) || !indices.every(index => index < vertices) ||
      ![...bounds.min, ...bounds.max].every(Number.isFinite) || !sections.length || sections.length > 512) return null

  const { append, finish } = meshBuffer()
  const attributes = {
    POSITION: append(positions, 3, 5126, 34962, { min: bounds.min, max: bounds.max }),
    TEXCOORD_0: append(uvs, 2, 5126, 34962),
  }
  if (normals) attributes.NORMAL = append(normals, 3, 5126, 34962)
  const materials = []
  const primitives = []
  let cursor = 0
  for (const section of sections) {
    if (section.start !== cursor || !Number.isInteger(section.count) || section.count < 3 ||
        section.count % 3 || section.count > indices.length - cursor) return null
    const slice = indices.subarray(cursor, cursor += section.count)
    const material = materials.push({
      name: clippedName(section.materialName),
      pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.65 },
    }) - 1
    primitives.push({ attributes, indices: append(slice, 1, indices.BYTES_PER_ELEMENT === 2 ? 5123 : 5125, 34963), material })
  }
  if (cursor !== indices.length) return null
  const { buffer, layout } = finish()
  const document = { asset: { version: '2.0', generator: 'Asset Viewer Unreal static mesh preview' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name }], meshes: [{ name, primitives }], materials, ...layout }
  return encodeGlb(document, [buffer], buffer.length)
}
