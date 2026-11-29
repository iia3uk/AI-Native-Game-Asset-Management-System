import { unityField } from '../../../../materials/unity/yaml.mjs'
import { localId, requirePrefab, unityList } from '../documents.mjs'
import { skinLayout, skinReference } from './mesh.mjs'

export function readSkinRenderer(body) {
  requirePrefab(unityField(body, 'serializedVersion') === '2' && unityField(body, 'm_BlendShapeWeights') === '[]',
    skinLayout)
  const root = localId(unityField(body, 'm_RootBone'))
  const joints = unityList(body, 'm_Bones', skinLayout).map(localId)
  requirePrefab(root && root !== '0' && joints.length > 0 && joints.length <= 256 &&
    joints.every(id => id && id !== '0') && new Set(joints).size === joints.length, skinReference)
  return { root, joints }
}

export function prefabSkinNodes(hierarchy, indices, { root, joints }, count) {
  const skeleton = indices.get(root)
  requirePrefab(skeleton !== undefined && joints.length === count, skinReference)
  const nodes = new Set()
  const names = new Set()
  for (const id of joints) {
    const index = indices.get(id)
    requirePrefab(index !== undefined && !names.has(hierarchy[index].name), skinReference)
    nodes.add(index)
    names.add(hierarchy[index].name)
    let ancestor = index
    while (ancestor !== null && ancestor !== skeleton) ancestor = hierarchy[ancestor].parentIndex
    requirePrefab(ancestor === skeleton, skinReference)
  }
  return { skeleton, joints: [...nodes] }
}
