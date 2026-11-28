import { realpath } from 'node:fs/promises'
import { checkedPath, readBoundedText } from '../files/asset-files.mjs'
import { IndexInputError } from '../index/index-errors.mjs'
import { availablePackageAssets } from './cleanup/retired.mjs'
import { packageRecovery } from './fidelity/recovery.mjs'
import { sharedDirectoryAvailable } from './storage/shared.mjs'
import { isUnrealArchive } from './unreal/containers.mjs'

export async function readPackageDocument(directory, name, maxBytes = 64 * 1024 ** 2) {
  const text = await readBoundedText(directory, name + '.json', maxBytes)
  if (text === null) return null
  try { return { text, data: JSON.parse(text) } } catch { return null }
}

export async function readPackageResult(importDirectory, job, maxBytes) {
  if (job?.type !== 'package-import' || job.status !== 'completed' || !job.result?.directory) return null
  let root
  if (job.result.storage) {
    const { storage, directoryIdentity } = job.result
    if (storage.id !== job.outputRootId || directoryIdentity?.path !== job.result.directory ||
        !sharedDirectoryAvailable({ storage, directory: directoryIdentity })) return null
    root = storage.path
  } else if (!job.outputRootId) root = await realpath(importDirectory).catch(() => null)
  const directory = root && await checkedPath(root, job.result.directory)
  if (!directory || directory === root) return null
  const manifest = await readPackageDocument(directory, 'manifest', maxBytes)
  const archive = isUnrealArchive(job.result.report?.packageFormat)
  const assets = archive ? manifest?.data?.entries : manifest?.data?.assets
  if (manifest?.data?.source?.sha256 !== job.sourceKey || !Array.isArray(assets)) return null
  return { root, directory, manifest, assets, archive }
}

export async function packageManifestPage(importDirectory, job, offset, limit) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new IndexInputError('Недопустимые параметры страницы.')
  }
  const result = await readPackageResult(importDirectory, job)
  if (!result) return null
  const [assets, dependencies] = await Promise.all([
    availablePackageAssets(result.directory, result.assets),
    readPackageDocument(result.directory, 'dependencies'),
  ])
  const manifest = result.manifest.data
  const format = job.result.report?.packageFormat ?? manifest.source.format
  const recover = packageRecovery({ assets, archive: result.archive, format, manifest }, dependencies)
  const page = assets.slice(offset, offset + limit)
  return { assets: page, recovery: page.map(recover), total: assets.length,
    nextOffset: offset + limit < assets.length ? offset + limit : null }
}
