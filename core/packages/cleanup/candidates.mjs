import { basename, dirname } from 'node:path'
import { editorAnimationMethod } from '../../conversion/unreal/animation/binding.mjs'
import { editorSkeletalMeshMethod } from '../../engines/unreal/source-mesh/run.mjs'
import { unrealFileType } from '../unreal/source.mjs'
import { unrealLooseSource } from '../unreal/loose/source.mjs'
import { relativeSourcePath } from './files.mjs'

const derivatives = new Set(['fbx', 'glb', 'png', 'tga', 'tiff', 'exr', 'wav', 'ogg', 'flac'])
const unity = new Set(['unity-project', 'unity-upm', 'unitypackage', 'unityfs', 'unity-serialized'])
const unreal = new Set(['unreal-project', 'unreal-content', 'unreal-asset', 'unreal-pak', 'unreal-iostore'])
const optionalEditorUnavailable = new Set(['unreal-editor-unavailable', 'unreal-version-unavailable', 'unreal-editor-version-unsupported'])
const resolvedDependencies = new Set(['resolved', 'guid-resolved'])

export function cleanupEngine(format) {
  return unity.has(format) ? 'unity' : unreal.has(format) ? 'unreal' : null
}

export function cleanupEligibility(format, assets, dependencies) {
  if (['unity-project', 'unity-upm', 'unreal-project'].includes(format)) return 'protected'
  if (!['unreal-content', 'unreal-asset'].includes(format)) return 'requires-archive'
  const ids = new Set(assets.map(asset => asset?.id))
  if (!Array.isArray(dependencies) || !assets.length || ids.size !== assets.length ||
      ids.has(undefined) || ids.has(null) || dependencies.some(link => !ids.has(link?.source) ||
        (link.status !== 'builtin' && (!resolvedDependencies.has(link.status) || !ids.has(link.target))))) {
    return 'dependencies-missing'
  }
  if (assets.some(asset => asset?.status !== 'converted' || !asset.output ||
      asset.issues?.some(issue => !optionalEditorUnavailable.has(issue)) ||
      [asset.artifact, ...(asset.exports ?? [])].some(item => item?.issues?.length || item?.status === 'failed'))) return 'partial'
  return 'requires-review'
}

function modelCopies(exports) {
  const methods = new Set(['ue-viewer', 'unreal-source-mesh'])
  const buffers = new Map(exports.filter(item => methods.has(item.method) && item.format === 'bin')
    .map(item => [item.path, item]))
  const copies = []
  for (const item of exports) {
    if (!methods.has(item.method)) continue
    if (item.method === 'ue-viewer' && item.format === 'psa') {
      const settings = item.settingsPath && exports.find(row => row.path === item.settingsPath &&
        row.role === 'actorx-settings' && row.method === item.method)
      if (!item.settingsPath || settings) copies.push(item, ...(settings ? [settings] : []))
    }
    if (item.format === 'gltf' && item.path.endsWith('.gltf')) {
      const buffer = buffers.get(item.path.slice(0, -5) + '.bin')
      if (buffer?.method === item.method) copies.push(item, buffer)
    }
  }
  return copies
}

function collisionCopies(exports) {
  const description = exports.find(item => item.method === 'unreal-source-collision' && item.role === 'collision-shapes')
  const preview = exports.find(item => item.method === 'unreal-source-collision' && item.role === 'collision-preview')
  if (preview) return description && preview.settingsPath === description.path ? [description, preview] : null
  return description ? description.shapes === 0 ? [description] : null : []
}

export async function* cleanupCandidates(format, source, _manifest, assets, selectedDirectory, signal) {
  if (!['unreal-content', 'unreal-asset'].includes(format)) return
  const directory = format === 'unreal-content' || selectedDirectory === true
  const input = { root: directory ? source : dirname(source), path: source, directory }
  const loose = await unrealLooseSource(input, signal)
  if (loose?.format !== format) return
  for (const asset of assets) {
    signal.throwIfAborted()
    const path = asset.sourcePath
    if (!relativeSourcePath(path) || unrealFileType(path) !== 'uasset' || asset.storage === 'cooked' ||
        (format === 'unreal-asset' && path !== basename(source)) || asset.collisionIssue) continue
    const exports = [asset.artifact, ...(asset.exports ?? [])].filter(Boolean)
    if (exports.some(item => !['converted', 'extracted', 'ready'].includes(item.status) ||
        item.method === editorSkeletalMeshMethod || item.method === editorAnimationMethod)) continue
    const rendered = exports.filter(item => item.role !== 'collision-preview' && derivatives.has(item.format))
    rendered.push(...modelCopies(exports))
    const collision = collisionCopies(exports)
    if (!rendered.length || !collision) continue
    const nativeCopy = { path: asset.output, size: asset.size, sha256: asset.hash }
    const products = new Set([...rendered, ...collision, ...exports])
    yield { root: loose.root, path, sha256: asset.hash, size: asset.size, backups: [nativeCopy, ...products] }
  }
}
