import { unityField, unityReference } from '../../../../materials/unity/yaml.mjs'
import { requirePrefab, unityList } from '../documents.mjs'

export const animationLayout = 'unity-prefab-animation-layout'
export const animationReference = 'unity-prefab-animation-reference'

export function readAnimationComponent(body) {
  const enabled = unityField(body, 'm_Enabled')
  requirePrefab(['0', '1'].includes(enabled), animationLayout)
  if (enabled === '0') return []
  requirePrefab(unityField(body, 'serializedVersion') === '4', animationLayout)
  const refs = unityList(body, 'm_Animations', animationLayout).map(unityReference)
  const playable = unityReference(unityField(body, 'm_Animation'))
  requirePrefab(playable && refs.length <= 32 && refs.every(ref => ref?.guid && ref.fileID !== '0'), animationReference)
  if (playable.fileID === '0') return refs
  requirePrefab(playable.guid && refs.some(ref => ref.guid === playable.guid && ref.fileID === playable.fileID), animationReference)
  return [playable, ...refs.filter(ref => ref.guid !== playable.guid || ref.fileID !== playable.fileID)]
}
