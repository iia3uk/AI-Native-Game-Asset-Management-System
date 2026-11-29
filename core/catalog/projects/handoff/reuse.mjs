import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { checkedPath, fileInfo, readBoundedText } from '../../../files/asset-files.mjs'
import { readVerifiedFile } from '../../../files/read-verified.mjs'
import { IndexConflictError } from '../../../index/index-errors.mjs'
import { verifyExportDestination } from '../../../packages/export/plan.mjs'
import { packageHashPattern } from '../../../packages/source.mjs'
import { generatedResourceLimit } from '../../../engines/defold/limits.mjs'
import { handoffManifestLimit, handoffManifestName } from './manifest.mjs'

const changed = () => new IndexConflictError('Автоматический экспорт изменился. Проверьте папку назначения.')

export const automaticHandoffName = key => 'AssetViewer-defold-' + key

export async function reusableHandoff(destination, plan, manifest, signal) {
  await verifyExportDestination(destination)
  const path = join(destination.path, automaticHandoffName(plan.key))
  const location = await lstat(path).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
  if (!location) return null
  if (!location.isDirectory() || !await checkedPath(destination.path, path)) throw changed()
  const directory = await checkedPath(path, 'Handoff')
  if (!directory) throw changed()
  const text = await readBoundedText(directory, handoffManifestName, handoffManifestLimit)
  let result
  try { result = JSON.parse(text) } catch { throw changed() }
  const { native, handoffKey, ...source } = result ?? {}
  const { native: expected, ...plannedSource } = manifest
  const { files, objects, compatibility, ...layout } = native ?? {}
  const { compatibility: plannedCompatibility, ...plannedLayout } = expected
  if (handoffKey !== plan.key || JSON.stringify(source) !== JSON.stringify(plannedSource) ||
      JSON.stringify(layout) !== JSON.stringify(plannedLayout) ||
      compatibility !== (expected.bob ? 'bob-build-pass' : plannedCompatibility) ||
      !Array.isArray(objects) || objects.length !== plan.ready || !Array.isArray(files) || files.length > 2000 ||
      !files.some(file => file?.path === expected.collection)) throw changed()
  let generatedBytes = 0
  for (const file of files) {
    if (!Number.isSafeInteger(file?.size) || file.size < 0) throw changed()
    generatedBytes += file.size
    if (generatedBytes > generatedResourceLimit) throw changed()
  }
  for (const file of [...manifest.files, ...files]) {
    signal.throwIfAborted()
    if (!file || typeof file.path !== 'string' || !packageHashPattern.test(file.sha256) ||
        !Number.isSafeInteger(file.size) || file.size < 0) throw changed()
    const verified = await fileInfo(directory, file.path)
    if (!verified || verified.info.size !== file.size ||
        (await readVerifiedFile(directory, verified, { signal, changed })).hash !== file.sha256) throw changed()
  }
  await verifyExportDestination(destination)
  if (!await checkedPath(destination.path, directory)) throw changed()
  return { ...plan, directory, native, reused: true }
}
