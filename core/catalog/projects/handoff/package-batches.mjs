import { generatedResourceLimit } from '../../../engines/defold/limits.mjs'
import { handoffAssetLimit } from './profile.mjs'

// Model bytes include embedded images. Leave room for generated prototypes and collision resources.
const modelBudget = generatedResourceLimit * 0.75

export function defoldPackageBatches(assets) {
  const groups = []
  let group = []
  let modelBytes = 0
  for (const asset of assets) {
    const bytes = asset.kind === 'model' ? asset.size : 0
    if (group.length && (group.length >= handoffAssetLimit || modelBytes + bytes > modelBudget)) {
      groups.push(group)
      group = []
      modelBytes = 0
    }
    group.push(asset)
    modelBytes += bytes
  }
  if (group.length) groups.push(group)
  return groups
}
