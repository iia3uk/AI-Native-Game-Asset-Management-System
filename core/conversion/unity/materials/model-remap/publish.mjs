import { restoreAuthoredUnityMaterials } from '../authored/publish.mjs'

export const modelRemapMethod = 'blender+unity-material-remap'
export const modelRemapVersion = 1

export function restoreUnityModelRemaps(file, remaps, sources, root, budget, signal) {
  return restoreAuthoredUnityMaterials(file, { ...remaps, diagnostic: 'unity-model-remap' }, sources, root, budget, signal)
}
