import { readFile } from 'node:fs/promises'
import { fileInfo } from '../../../files/asset-files.mjs'
import { animationDocument } from '../../../engines/unity/bundle/animation-protocol.mjs'
import { bundleIdentity } from '../bundle-names.mjs'

export async function saveBundleClip(asset, stage, store, { method, converterVersion }, signal) {
  const { file, size, ...entry } = asset
  const input = await fileInfo(stage, file)
  const failed = { ...entry, status: 'failed', issue: 'unity-bundle-animation-output' }
  if (!input || input.info.size !== size) return failed
  const bytes = await readFile(input.path, { signal })
  let data
  try { data = JSON.parse(bytes.toString('utf8')) } catch { return failed }
  if (bytes.length !== size || !animationDocument(data, entry)) return failed
  const { id, label } = bundleIdentity(entry)
  const path = 'Animations/' + id + '/Clip' + (label ? '-' + label : '') + '.json'
  const artifact = await store.save(path, input, { status: 'converted', format: 'json', role: 'animation',
    method: method + '-transform-animation', converterVersion })
  return { ...entry, id, status: artifact.status, artifact }
}
