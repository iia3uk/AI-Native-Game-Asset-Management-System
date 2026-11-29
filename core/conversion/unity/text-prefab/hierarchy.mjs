import { unityCollection, unityField, unityReference, unityVector, unquote } from '../../../materials/unity/yaml.mjs'
import { localId, requirePrefab, unityList, vector3 } from './documents.mjs'
import { readSkinRenderer } from './skin/renderer.mjs'
import { readAnimationComponent } from './animation/component.mjs'

const hierarchy = 'unity-prefab-text-layout'
const unsupported = 'unity-prefab-components-unsupported'
const types = new Map([['1', 'GameObject'], ['4', 'Transform'], ['23', 'MeshRenderer'], ['33', 'MeshFilter'],
  ['64', 'MeshCollider'], ['65', 'BoxCollider'], ['111', 'Animation'], ['135', 'SphereCollider'],
  ['136', 'CapsuleCollider'], ['137', 'SkinnedMeshRenderer']])

const list = (body, key, label) => unityList(body, key, hierarchy, label)

export function readPrefabHierarchy(documents) {
  const gameObjects = new Map()
  const transforms = new Map()
  for (const [id, { type, body }] of documents) {
    const kind = types.get(type)
    requirePrefab(kind && body.startsWith(kind + ':'), unsupported)
    requirePrefab(['m_CorrespondingSourceObject', 'm_PrefabInstance', 'm_PrefabAsset']
      .every(field => localId(unityField(body, field)) === '0'), hierarchy)
    if (type === '1') {
      const active = unityField(body, 'm_IsActive')
      const name = unquote(unityField(body, 'm_Name') ?? '')
      const components = list(body, 'm_Component', 'component: ').map(localId)
      requirePrefab(['0', '1'].includes(active) && name.length > 0 && name.length <= 180 && !/[\x00-\x1f]/.test(name) &&
        components.length > 0 && components.every(id => id && id !== '0') && new Set(components).size === components.length, hierarchy)
      gameObjects.set(id, { active: active === '1', name, components, layer: unityField(body, 'm_Layer') })
    } else if (type === '4') {
      const owner = localId(unityField(body, 'm_GameObject'))
      const parent = localId(unityField(body, 'm_Father'))
      const children = list(body, 'm_Children').map(localId)
      const translation = vector3(body, 'm_LocalPosition')
      const rotation = unityVector(unityField(body, 'm_LocalRotation') ?? '', ['x', 'y', 'z', 'w'])
      const scale = vector3(body, 'm_LocalScale')
      requirePrefab(parent && children.every(id => id && id !== '0') && new Set(children).size === children.length &&
        translation?.every(value => Math.abs(value) <= 1e6) && rotation &&
        Math.abs(Math.hypot(...rotation) - 1) <= 0.001 &&
        scale?.every(value => Math.abs(value) > 1e-6 && Math.abs(value) <= 1e4), hierarchy)
      const length = Math.hypot(...rotation)
      transforms.set(id, { id, owner, parent, children, translation, rotation: rotation.map(value => value / length), scale })
    }
  }
  requirePrefab(transforms.size > 0 && transforms.size <= 256 && transforms.size === gameObjects.size, hierarchy)
  const claimed = new Set()
  for (const [owner, game] of gameObjects) {
    const parts = game.components.map(id => {
      const data = documents.get(id)
      requirePrefab(data && data.type !== '1' && !claimed.has(id) && localId(unityField(data.body, 'm_GameObject')) === owner, hierarchy)
      claimed.add(id)
      return { id, ...data }
    })
    const only = type => {
      const hits = parts.filter(component => component.type === type)
      requirePrefab(hits.length < 2, hierarchy)
      return hits[0]
    }
    const transform = transforms.get(only('4')?.id)
    requirePrefab(transform, hierarchy)
    transform.name = game.name
    transform.active = game.active
    transform.layer = game.layer
    transform.colliders = parts.filter(component => ['64', '65', '135', '136'].includes(component.type))
    const animation = only('111')?.body
    if (animation) transform.clips = readAnimationComponent(animation)
    const staticRenderer = only('23')?.body
    const skinRenderer = only('137')?.body
    const filter = only('33')?.body
    requirePrefab(!skinRenderer || !(staticRenderer || filter), unsupported)
    const renderer = skinRenderer ?? staticRenderer
    if (!renderer) continue
    const enabled = unityField(renderer, 'm_Enabled')
    requirePrefab(['0', '1'].includes(enabled), hierarchy)
    if (enabled === '0') continue
    const mesh = unityReference(unityField(skinRenderer ?? filter ?? '', 'm_Mesh'))
    const material = list(renderer, 'm_Materials').map(unityReference)
    const streams = unityField(renderer, 'm_AdditionalVertexStreams')
    const batchRoot = unityField(renderer, 'm_StaticBatchRoot')
    const batch = unityCollection(renderer, 'm_StaticBatchInfo')
    requirePrefab((!streams || localId(streams) === '0') &&
      (!batchRoot || localId(batchRoot) === '0') &&
      !/^    (?:firstSubMesh|subMeshCount): [1-9]/m.test(batch), unsupported)
    transform.render = { mesh, material, ...(skinRenderer && { skin: readSkinRenderer(skinRenderer) }) }
  }
  requirePrefab(claimed.size + gameObjects.size === documents.size, hierarchy)
  const roots = [...transforms.values()].filter(item => item.parent === '0')
  requirePrefab(roots.length === 1, hierarchy)
  const ordered = []
  const visited = new Set()
  function visit(item, parent, active) {
    requirePrefab(!visited.has(item.id), hierarchy)
    visited.add(item.id)
    item.parentIndex = parent
    item.active &&= active
    const index = ordered.push(item) - 1
    for (const id of item.children) {
      const child = transforms.get(id)
      requirePrefab(child?.parent === item.id, hierarchy)
      visit(child, index, item.active)
    }
  }
  visit(roots[0], null, true)
  requirePrefab(ordered.length === transforms.size, hierarchy)
  return ordered
}
