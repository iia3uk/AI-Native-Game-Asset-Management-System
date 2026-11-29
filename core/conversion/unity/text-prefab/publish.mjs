import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { unityShaderProfile } from '../../../materials/unity/shaders.mjs'
import { encodeGlb } from '../../glb.mjs'
import { modelArtifact } from '../../artifacts.mjs'
import { restorePrefabColor } from '../materials/prefab-color.mjs'
import { standardSurface } from '../materials/standard-surface.mjs'
import { standardSlotActive, unit } from '../materials/standard-slots.mjs'
import { savePrefabCollision } from '../prefab-collision.mjs'
import { PrefabInputError, prefabMethod, prefabVersion, requirePrefab, verifiedUnityText } from './documents.mjs'
import { readStaticPrefab } from './hierarchy.mjs'
import { staticPrefabCollision } from './collision.mjs'
import { readTextMesh } from './mesh.mjs'

const materialIssue = 'unity-prefab-material-unsupported'
const referenceIssue = 'unity-prefab-mesh-reference'
const linear = value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4

async function buildGlb(hierarchy, sources, root, signal) {
  const asset = { version: '2.0', generator: 'Asset Viewer Unity text Prefab' }
  const nodes = hierarchy.map(({ name, translation: [x, y, z], rotation: [qx, qy, qz, qw], scale }) =>
    ({ name, translation: [-x, y, z], rotation: [qx, -qy, -qz, qw], scale }))
  const document = { asset, scene: 0, scenes: [{ nodes: [0] }], nodes, meshes: [], materials: [],
    accessors: [], bufferViews: [], buffers: [] }
  const buffers = []
  let size = 0
  const materials = new Map()
  const geometries = new Map()
  const bindings = []

  function accessor({ buffer, ...shape }, target) {
    requirePrefab(size + buffer.length <= 64 * 1024 ** 2, 'unity-prefab-geometry-limit')
    const bufferView = document.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: buffer.length, target }) - 1
    buffers.push(buffer)
    size += buffer.length
    return document.accessors.push({ bufferView, ...shape }) - 1
  }

  function materialIndex(reference, hasUV) {
    requirePrefab(reference, materialIssue)
    const key = (reference.guid ?? '') + ':' + reference.fileID
    if (materials.has(key)) {
      const stored = materials.get(key)
      requirePrefab(hasUV || !stored.textured, materialIssue)
      return stored.index
    }
    if (!reference.guid && reference.fileID === '0') {
      const index = document.materials.push({ name: 'Default', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.5 } }) - 1
      materials.set(key, { index, textured: false })
      return index
    }
    const source = sources.materialSources.get(reference.guid)
    requirePrefab(source?.fileID === reference.fileID && unityShaderProfile(source.shader) === 'standard' &&
      (!source.parent || source.parent.fileID === '0'), materialIssue)
    const surface = standardSurface(source)
    requirePrefab(!surface.issue && ['OPAQUE', 'MASK'].includes(surface.alphaMode), materialIssue)
    const keywords = new Set(source.keywords)
    const textureSlots = source.textures.filter(slot => slot.reference && slot.reference.fileID !== '0' &&
      standardSlotActive(slot.property, keywords))
    requirePrefab(textureSlots.length <= 1 &&
      (!textureSlots.length || hasUV && textureSlots[0].property === '_MainTex' && textureSlots[0].reference.guid &&
        textureSlots[0].reference.fileID === '2800000' && textureSlots[0].scale?.every(Number.isFinite) &&
        textureSlots[0].offset?.every(Number.isFinite)) &&
      !keywords.has('_EMISSION') && !keywords.has('_SMOOTHNESS_TEXTURE_ALBEDO_CHANNEL_A'), materialIssue)
    const rgba = (source.colors._Color ?? [1, 1, 1, 1]).map(unit)
    const name = 'Unity ' + reference.guid + ':' + reference.fileID
    const index = document.materials.push({ name, alphaMode: surface.alphaMode,
      ...(surface.alphaMode === 'MASK' && { alphaCutoff: surface.alphaCutoff }),
      pbrMetallicRoughness: { baseColorFactor: [...rgba.slice(0, 3).map(linear), rgba[3]],
        metallicFactor: unit(source.numbers._Metallic ?? 0), roughnessFactor: 1 - unit(source.numbers._Glossiness ?? 0.5) } }) - 1
    const textured = textureSlots.length > 0
    materials.set(key, { index, textured })
    if (textured) bindings.push({ name, guid: reference.guid, fileID: reference.fileID })
    return index
  }

  for (const [index, node] of hierarchy.entries()) {
    signal.throwIfAborted()
    if (node.parentIndex !== null) (nodes[node.parentIndex].children ??= []).push(index)
    if (!node.active || !node.render) continue
    const { mesh, material } = node.render
    const source = sources.byGuid.get(mesh?.guid)
    requirePrefab(source?.output && source.fileIDs.includes(mesh.fileID) && /\.asset$/i.test(source.sourcePath), referenceIssue)
    const key = source.id + ':' + mesh.fileID
    if (!geometries.has(key)) {
      requirePrefab(geometries.size < 64, 'unity-prefab-geometry-limit')
      const text = await verifiedUnityText(root, source, signal)
      requirePrefab(text, referenceIssue)
      const geometry = readTextMesh(text, mesh.fileID, signal)
      const attributes = Object.fromEntries([...geometry.channels].map(([name, channel]) => [name, accessor(channel, 34962)]))
      const submeshes = geometry.submeshes.map(indices => accessor(indices, 34963))
      geometries.set(key, { name: geometry.name, attributes, submeshes })
    }
    const geometry = geometries.get(key)
    requirePrefab(geometry.submeshes.length === material.length && document.materials.length <= 128, materialIssue)
    const primitives = geometry.submeshes.map((indices, slot) => ({ attributes: geometry.attributes, indices,
      material: materialIndex(material[slot], geometry.attributes.TEXCOORD_0 !== undefined) }))
    nodes[index].mesh = document.meshes.push({ name: geometry.name, primitives }) - 1
  }
  requirePrefab(document.meshes.length > 0 && document.materials.length <= 128, 'unity-prefab-no-static-model')
  document.buffers.push({ byteLength: size })
  return { bytes: encodeGlb(document, buffers, size), bindings }
}

export async function publishTextPrefab(entry, { store, scratch, signal, sources }) {
  const details = { format: 'glb', role: 'prefab', method: prefabMethod, unityGUID: entry.id, converterVersion: prefabVersion }
  let directory
  try {
    const text = await verifiedUnityText(store.root, entry, signal)
    requirePrefab(text, 'unity-prefab-text-layout')
    const hierarchy = readStaticPrefab(text)
    const { bytes, bindings } = await buildGlb(hierarchy, sources, store.root, signal)
    directory = await mkdtemp(join(scratch, 'text-prefab-'))
    const path = join(directory, 'asset.glb')
    await writeFile(path, bytes, { flag: 'wx', signal })
    let file = await modelArtifact(directory, 'asset.glb', 'glb', signal)
    requirePrefab(file, 'unity-prefab-invalid-glb')
    const color = await restorePrefabColor(file, bindings, sources, store.root, null, signal)
    requirePrefab(!color.issues?.length && bindings.length === (color.bindingsRestored ?? 0), materialIssue)
    if (color.restored) file = await modelArtifact(directory, 'asset.glb', 'glb', signal)
    requirePrefab(file, 'unity-prefab-invalid-glb')
    const name = posix.basename(entry.sourcePath, posix.extname(entry.sourcePath))
    const shapes = staticPrefabCollision(hierarchy)
    const model = await store.save('Previews/' + entry.id + '/Prefab/' + name + '.glb', file, {
      ...details, status: 'converted', ...(color.sources?.length && { embeddedSourceTextures: color.sources }),
      ...(shapes.status === 'partial' && { issues: ['unity-prefab-collision-partial'] }),
    })
    if (!model.path) return [model]
    const collision = await savePrefabCollision(entry, model, shapes, scratch, store, signal)
    return collision ? [model, collision] : [model]
  } catch (error) {
    if (!(error instanceof PrefabInputError)) throw error
    return [{ ...details, status: 'requires-engine', issue: error.message }]
  } finally {
    if (directory) await rm(directory, { force: true, recursive: true })
  }
}
