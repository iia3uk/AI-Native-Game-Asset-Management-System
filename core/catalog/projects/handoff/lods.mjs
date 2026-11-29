import { extname, join, relative } from 'node:path'
import { inside, pathKey, portablePath } from '../../../files/asset-files.mjs'
import { packageArtifactPaths, recordedArtifact } from '../../../packages/artifact-files.mjs'
import { readPackageResult } from '../../../packages/manifest-page.mjs'
import { isUnrealArchive } from '../../../packages/unreal/containers.mjs'
import { isUnrealLoose } from '../../../packages/unreal/loose/source.mjs'

async function indexLods(importDirectory, job, asset, signal) {
  const format = job?.result?.report?.packageFormat
  if (!(isUnrealArchive(format) || isUnrealLoose(format)) || job.result.library?.id !== asset.libraryId ||
      pathKey(job.result.library.root ?? '') !== pathKey(asset.root)) return null
  const result = await readPackageResult(importDirectory, job)
  if (!result || !inside(result.directory, asset.root)) return null
  const byPath = new Map()
  for (const row of result.assets) {
    signal.throwIfAborted()
    if (!row || typeof row !== 'object') continue
    const siblings = []
    for (const artifact of packageArtifactPaths(row)) {
      if (!recordedArtifact(artifact) || artifact.role !== 'model' || !['glb', 'gltf'].includes(artifact.format) ||
          !Number.isSafeInteger(artifact.lod) || artifact.lod < 0 || artifact.lod > 7 ||
          !Number.isSafeInteger(artifact.size) || artifact.size <= 0) continue
      const absolute = join(result.directory, artifact.path)
      if (!inside(asset.root, absolute)) continue
      const path = portablePath(relative(asset.root, absolute))
      const key = pathKey(path)
      const record = { path, key, format: artifact.format, lod: artifact.lod, hash: artifact.sha256,
        size: artifact.size, siblings }
      if (extname(path).slice(1).toLowerCase() !== record.format) continue
      siblings.push(record)
      byPath.set(key, byPath.has(key) ? null : record)
    }
  }
  return byPath
}

const matches = (record, row) => row?.path === record.path && row.hash === record.hash && row.size === record.size

export function defoldLodLookup(index, importDirectory, preferred, signal) {
  const libraries = new Map()
  return async asset => {
    if (!importDirectory) return []
    const { libraryId } = asset
    if (!libraries.has(libraryId)) {
      const job = preferred?.result?.library?.id === libraryId ? preferred : index.jobs.completedImport(libraryId)
      libraries.set(libraryId, indexLods(importDirectory, job, asset, signal))
    }
    const byPath = await libraries.get(libraryId)
    const source = byPath?.get(pathKey(asset.path))
    if (!source || !matches(source, asset)) return []
    const candidates = source.siblings.filter(record => record.format === source.format && record.lod > source.lod &&
      byPath.get(record.key) === record)
    if (candidates.length > 64) return []
    const rows = new Map(index.assetPaths(libraryId, candidates.map(record => record.path)).map(row => [row.path, row]))
    return candidates.sort((a, b) => a.lod - b.lod || a.path.localeCompare(b.path, 'en')).flatMap(record => {
      const row = rows.get(record.path)
      return matches(record, row) ? [{ asset: { ...row, libraryId, available: true }, from: source.lod, to: record.lod }] : []
    })
  }
}
