import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { encodeGlb } from '../../glb.mjs'
import { modelArtifact } from '../../artifacts.mjs'
import { restoreAuthoredUnityMaterials } from '../materials/authored/publish.mjs'
import { savePrefabCollision } from '../prefab-collision.mjs'
import { PrefabInputError, prefabMethod, prefabVersion, requirePrefab } from './documents.mjs'
import { readPrefabHierarchy } from './hierarchy.mjs'
import { staticPrefabCollision } from './collision.mjs'
import { readReferencedTextMesh } from './mesh-source.mjs'
import { materialIssue, textPrefabMaterials } from './materials.mjs'
import { expandPrefab } from './instances/expand.mjs'
import { prefabAnimations } from './animation/publish.mjs'
import { prefabSkinNodes } from './skin/renderer.mjs'

async function buildGlb(hierarchy, sources, root, signal) {
  const asset = { version: '2.0', generator: 'Asset Viewer Unity text Prefab' }
  const nodes = hierarchy.map(({ name, translation: [x, y, z], rotation: [qx, qy, qz, qw], scale }) =>
    ({ name, translation: [-x, y, z], rotation: [qx, -qy, -qz, qw], scale }))
  const document = { asset, scene: 0, scenes: [{ nodes: [0] }], nodes, meshes: [], materials: [],
    accessors: [], bufferViews: [], buffers: [] }
  const buffers = []
  let size = 0
  const { materialIndex, recipe } = textPrefabMaterials(document, sources)
  const geometries = new Map()
  const indices = new Map(hierarchy.map((node, index) => [node.id, index]))

  function accessor({ buffer, ...shape }, target) {
    requirePrefab(size + buffer.length <= 64 * 1024 ** 2, 'unity-prefab-geometry-limit')
    const bufferView = document.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: buffer.length, target }) - 1
    buffers.push(buffer)
    size += buffer.length
    return document.accessors.push({ bufferView, ...shape }) - 1
  }

  for (const [index, node] of hierarchy.entries()) {
    signal.throwIfAborted()
    if (node.parentIndex !== null) (nodes[node.parentIndex].children ??= []).push(index)
    if (!node.active || !node.render) continue
    const { mesh, material, skin } = node.render
    const key = mesh?.guid + ':' + mesh?.fileID + (skin ? ':skin' : '')
    if (!geometries.has(key)) {
      requirePrefab(geometries.size < 64, 'unity-prefab-geometry-limit')
      const geometry = await readReferencedTextMesh(root, sources.byGuid, mesh, signal, { skinned: Boolean(skin) })
      const attributes = Object.fromEntries([...geometry.channels].map(([name, channel]) => [name, accessor(channel, 34962)]))
      const submeshes = geometry.submeshes.map(indices => accessor(indices, 34963))
      const inverse = geometry.inverseBindMatrices
      geometries.set(key, { name: geometry.name, attributes, submeshes,
        ...(inverse && { inverse: { id: accessor(inverse), count: inverse.count } }) })
    }
    const geometry = geometries.get(key)
    requirePrefab(geometry.submeshes.length === material.length, materialIssue)
    const primitives = geometry.submeshes.map((indices, slot) => ({ attributes: geometry.attributes, indices,
      material: materialIndex(material[slot]) }))
    nodes[index].mesh = document.meshes.push({ name: geometry.name, primitives }) - 1
    if (skin) {
      const binding = prefabSkinNodes(hierarchy, indices, skin, geometry.inverse.count)
      nodes[index].skin = (document.skins ??= []).push({ ...binding, inverseBindMatrices: geometry.inverse.id }) - 1
    }
  }
  requirePrefab(document.meshes.length > 0, 'unity-prefab-no-static-model')
  await prefabAnimations(document, hierarchy, root, sources.byGuid, accessor, signal)
  document.buffers.push({ byteLength: size })
  return { bytes: encodeGlb(document, buffers, size), recipe,
    dynamic: Boolean(document.skins?.length || document.animations?.length) }
}

export async function publishTextPrefab(entry, { store, scratch, signal, deadline, sources, meshBudget, mapsBudget }) {
  const details = { format: 'glb', role: 'prefab', method: prefabMethod, unityGUID: entry.id, converterVersion: prefabVersion }
  let directory
  try {
    const documents = await expandPrefab(store.root, entry, sources.byGuid, signal)
    const hierarchy = readPrefabHierarchy(documents)
    const { bytes, recipe, dynamic } = await buildGlb(hierarchy, sources, store.root, signal)
    directory = await mkdtemp(join(scratch, 'text-prefab-'))
    const path = join(directory, 'asset.glb')
    await writeFile(path, bytes, { flag: 'wx', signal })
    const draft = await modelArtifact(directory, 'asset.glb', 'glb', signal)
    requirePrefab(draft, 'unity-prefab-invalid-glb')
    const restored = recipe.slots.length ? await restoreAuthoredUnityMaterials(draft, recipe, sources, store.root, mapsBudget, signal) : null
    if (restored && (restored.bindings.slots !== recipe.slots.length || restored.issues.some(issue => issue !== 'texture-anisotropy'))) {
      return [{ ...details, status: 'requires-engine', issue: materialIssue, issues: restored.issues }]
    }
    const file = restored ? await modelArtifact(directory, 'asset.glb', 'glb', signal) : draft
    requirePrefab(file, 'unity-prefab-invalid-glb')
    const name = posix.basename(entry.sourcePath, posix.extname(entry.sourcePath))
    const dynamicColliders = dynamic && hierarchy.some(node => node.active && node.colliders.length)
    const shapes = dynamic ? null :
      await staticPrefabCollision(hierarchy, { root: store.root, sources: sources.byGuid, meshBudget, signal })
    signal.throwIfAborted()
    const model = await store.save('Previews/' + entry.id + '/Prefab/' + name + '.glb', file, {
      ...details, status: 'converted', ...(restored && { materialBindings: restored.bindings }),
      ...(restored?.sources.length && { embeddedSourceTextures: restored.sources }),
      issues: [...(restored?.issues ?? []), ...(shapes?.status === 'partial' ? ['unity-prefab-collision-partial'] : []),
        ...(dynamicColliders ? ['unity-prefab-dynamic-collision'] : [])],
    })
    if (!model.path) return [model]
    const collision = await savePrefabCollision(entry, model, shapes, scratch, store, signal)
    return collision ? [model, collision] : [model]
  } catch (error) {
    if (deadline.aborted && signal.reason === deadline.reason && (error === deadline.reason || error.name === 'AbortError')) {
      return [{ ...details, status: 'failed', issue: 'batch-time-limit' }]
    }
    if (!(error instanceof PrefabInputError)) throw error
    return [{ ...details, status: 'requires-engine', issue: error.message }]
  } finally {
    if (directory) await rm(directory, { force: true, recursive: true })
  }
}
