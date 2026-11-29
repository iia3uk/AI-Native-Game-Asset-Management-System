import { recordedArtifact } from '../../../packages/artifact-files.mjs'

function textureHashes(files) {
  return new Set((Array.isArray(files) && files.length <= 128 ? files : [])
    .filter(file => file && recordedArtifact(file)).map(file => file.sha256))
}

const modelKey = (model, triangles, meshes) => [model.guid, model.sha256, triangles, meshes].join(':')

export function addPrefabSources(coverage, candidate, metrics) {
  if (!Array.isArray(candidate.ownedSourceModels) || candidate.ownedSourceModels.length > 128) return
  const embedded = textureHashes(candidate.embeddedTextures)
  for (const model of candidate.ownedSourceModels) {
    if (!model?.fileIDs?.length || !Array.isArray(model.fileIDs) || model.triangles > metrics.triangles ||
        model.fileIDs.length > metrics.meshes) continue
    const key = modelKey(model, model.triangles, model.fileIDs.length)
    const alternatives = coverage.get(key) ?? []
    alternatives.push(embedded)
    coverage.set(key, alternatives)
  }
}

export function coveredPrefabSource(coverage, candidate, metrics) {
  const source = candidate.sourceModel
  if (!source || !metrics) return false
  const { scene } = source
  if (!scene || scene.triangles !== metrics.triangles || scene.meshes !== metrics.meshes ||
      scene.bones !== 0 || scene.animations !== 0 || scene.morphTargets !== 0 ||
      metrics.skins !== 0 || metrics.animations !== 0) return false
  const alternatives = coverage.get(modelKey(source, metrics.triangles, metrics.meshes))
  const embedded = textureHashes(candidate.embeddedTextures)
  if (embedded.size < metrics.textures) return false
  return alternatives?.some(textures => [...embedded].every(hash => textures.has(hash))) ?? false
}
