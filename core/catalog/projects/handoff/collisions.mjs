import { relative } from 'node:path'
import { fileInfo, inside, pathKey, portablePath } from '../../../files/asset-files.mjs'
import { readVerifiedFile } from '../../../files/read-verified.mjs'
import { IndexConflictError } from '../../../index/index-errors.mjs'
import { packageArtifactPaths, recordedArtifact } from '../../../packages/artifact-files.mjs'
import { readPackageResult } from '../../../packages/manifest-page.mjs'
import { isUnrealArchive } from '../../../packages/unreal/containers.mjs'
import { isUnrealLoose } from '../../../packages/unreal/loose/source.mjs'
import { unrealCollisionShapes } from '../../../engines/defold/collision/unreal.mjs'

const documentLimit = 1024 ** 2
const unavailable = () => ({ issues: ['collision-unavailable'] })
const changed = () => new IndexConflictError('Файл описания коллизии изменился.')

export function unrealPackageJob(job) {
  const format = job?.result?.report?.packageFormat
  return job?.type === 'package-import' && job.status === 'completed' && (isUnrealArchive(format) || isUnrealLoose(format))
}

async function collisionIndex(importDirectory, job, asset, signal) {
  if (!importDirectory || !unrealPackageJob(job) || job.result.library?.id !== asset.libraryId ||
      pathKey(job.result.library.root ?? '') !== pathKey(asset.root)) return null
  const managed = await readPackageResult(importDirectory, job)
  if (!managed || !inside(managed.directory, asset.root)) return null
  const directory = managed.directory
  const prefix = portablePath(relative(directory, asset.root))
  const models = new Map()
  for (const row of managed.assets) {
    signal.throwIfAborted()
    if (!row || typeof row !== 'object') continue
    const artifacts = packageArtifactPaths(row).filter(recordedArtifact)
    const documents = artifacts.filter(file => file.role === 'collision-shapes' && file.format === 'json')
    const sourcePath = managed.archive ? row.path : row.sourcePath
    for (const file of artifacts.filter(file => file.role === 'model' && ['gltf', 'glb'].includes(file.format))) {
      const path = (prefix ? prefix + '/' : '') + file.path
      const key = pathKey(path)
      const prior = models.get(key)
      if (prior?.row === row) {
        if (prior.path !== path || prior.hash !== file.sha256) models.set(key, { ambiguous: true })
        continue
      }
      models.set(key, prior ? { ambiguous: true } : { row, path, hash: file.sha256, size: file.size, documents, sourcePath })
    }
  }
  return { directory, models }
}

async function readCollision(root, artifact, sourcePath, signal) {
  const file = await fileInfo(root, artifact.path)
  if (!file || file.info.size > documentLimit || file.info.size !== artifact.size) return null
  let document
  try {
    const { prefix, hash } = await readVerifiedFile(root, file, { capture: documentLimit, signal, changed })
    if (hash !== artifact.sha256) return null
    document = JSON.parse(prefix)
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof SyntaxError || error instanceof IndexConflictError ||
        ['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(error.code)) return null
    throw error
  }
  if (document?.version !== 1 || document.sourcePath !== sourcePath || document.axisOrder !== 'Unreal XYZ' ||
      document.lengthUnit !== 'cm' || document.rotationUnit !== 'degrees' || document.quaternionOrder !== 'xyzw') return null
  return document
}

export function defoldCollisionLookup(index, importDirectory, preferred, signal) {
  const libraries = new Map()
  return async (asset, physics) => {
    if (!libraries.has(asset.libraryId)) {
      const job = preferred?.result?.library?.id === asset.libraryId ? preferred : index.jobs.completedImport(asset.libraryId)
      libraries.set(asset.libraryId, collisionIndex(importDirectory, job, asset, signal))
    }
    const library = await libraries.get(asset.libraryId)
    const match = library?.models.get(pathKey(asset.path))
    if (!match) return null
    if (match.ambiguous || match.path !== asset.path || match.hash !== asset.hash || match.size !== asset.size) return unavailable()
    if (!match.documents.length && !match.row.collisionIssue) return null
    if (match.documents.length !== 1 || typeof match.sourcePath !== 'string') return unavailable()
    const [artifact] = match.documents
    const document = await readCollision(library.directory, artifact, match.sourcePath, signal)
    if (!document) return unavailable()
    const { shapes, issues } = unrealCollisionShapes(document, physics)
    if (match.row.collisionIssue && !issues.includes('collision-partial')) issues.push('collision-partial')
    return { shapes, issues, sha256: artifact.sha256 }
  }
}
