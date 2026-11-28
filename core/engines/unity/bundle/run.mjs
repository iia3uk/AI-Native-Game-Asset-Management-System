import { mkdir, statfs, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { freemem } from 'node:os'
import { availableMemory } from 'node:process'
import { fileInfo } from '../../../files/asset-files.mjs'
import { sameSource } from '../../../files/hash.mjs'
import { findWorker, runJsonWorker } from '../../worker-process.mjs'
import { findSerializedCompanions, serializedCompanionNames } from '../serialized/companions.mjs'
import { stageFile } from './stage-file.mjs'
import { bundleOutputBudget } from './budget.mjs'
import { bundleInputLimit, findBundleDependencies } from './source-dependencies.mjs'

export const inputLimit = bundleInputLimit
export const assetsToolsVersion = '3.0.5'

export function locateBundleWorker() {
  return findWorker('unity-bundle', 'AssetViewer.UnityBundle', 'ASSET_VIEWER_UNITY_BUNDLE')
}

export async function stageBundle(source, workspace, inspectOnly, signal) {
  const resources = source.resources
  const available = await statfs(workspace, { bigint: true })
  const inputBytes = resources.reduce((size, resource) => size + resource.file.info.size, source.file.info.size)
  const outputLimit = bundleOutputBudget({ inputBytes, freeBytes: available.bavail * available.bsize,
    memoryBytes: Math.min(availableMemory(), freemem()), inspectOnly })
  if (outputLimit === null) return { issue: 'unity-bundle-space-limit' }
  for (const { file, staged } of [{ file: source.file, staged: 'input.bundle' }, ...resources]) {
    if (!await stageFile(source.root, file, join(workspace, staged), signal)) return { issue: 'unity-bundle-source-changed' }
  }
  const primary = await fileInfo(source.root, source.file.path)
  if (!primary || !sameSource(primary.info, source.file.info)) return { issue: 'unity-bundle-source-changed' }
  const current = source.serialized ? await findSerializedCompanions(source.root, source.file.path) :
    await findBundleDependencies(source.root, primary, signal)
  if (current.length !== resources.length || current.some((resource, index) =>
    resource.name !== resources[index].name || !sameSource(resource.file.info, resources[index].file.info))) {
    return { issue: 'unity-bundle-source-changed' }
  }
  await mkdir(join(workspace, 'output'))
  const companions = source.serialized &&
    Object.fromEntries(serializedCompanionNames(source.file.path).map(({ role, name }) => [role, name]))
  await writeFile(join(workspace, 'request.json'), JSON.stringify({ protocol: 1, inspectOnly, outputLimit,
    serialized: source.serialized, ...(companions && { companions }),
    ...(!source.serialized && resources.length && { bundleDependencies: resources.length }) }),
    { flag: 'wx', signal })
  return { outputLimit }
}

export function runBundleWorker(executable, workspace, signal) {
  return runJsonWorker(executable, workspace, {
    timeout: 90_000, failure: 'unity-bundle-worker-failed', timedOut: 'unity-bundle-worker-timeout', signal,
  })
}
