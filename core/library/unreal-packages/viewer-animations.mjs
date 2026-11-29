import { fileInfo, readBoundedText } from '../../files/asset-files.mjs'
import { readVerifiedFile } from '../../files/read-verified.mjs'
import { actorXClips, actorXSettings, maxClipBytes, maxSettingsBytes } from '../../conversion/unreal/viewer/actorx/clips.mjs'
import { actorXBinding, viewerSkeleton } from '../../conversion/unreal/viewer/actorx/skeleton.mjs'
import { actorXTracks, appendActorXAnimations } from '../../conversion/unreal/viewer/actorx/tracks.mjs'
import { catalogJson } from './documents.mjs'

const previewLimit = 16 * 1024 ** 2
const changed = () => new Error('UE Viewer animation changed while reading')

export function markViewerAnimations(file, document, inputs) {
  if (inputs.length && !document.animations?.length && viewerSkeleton(document)) file.actorXPreview = true
}

async function readClip(root, item, signal) {
  const file = await fileInfo(root, item.path)
  if (!file || file.info.size !== item.size || file.info.size > maxClipBytes) return null
  const { prefix } = await readVerifiedFile(root, file, { capture: maxClipBytes, changed, signal })
  const psa = actorXClips(prefix)
  if (!psa) return null
  const path = item.path.slice(0, -4) + '.config'
  const config = await readBoundedText(root, path, maxSettingsBytes)
  if (config === null && await fileInfo(root, path)) return null
  const settings = actorXSettings(config ?? '', psa)
  return settings && { psa, settings }
}

export async function viewerAnimationPreview(root, file, inputs, signal) {
  const document = await catalogJson(root, file.path, 1024 ** 2)
  const skeleton = viewerSkeleton(document)
  if (!skeleton || document.animations?.length || !Array.isArray(document.buffers) ||
      !Array.isArray(document.bufferViews) || !Array.isArray(document.accessors)) return null
  const clips = new Map()
  const duplicates = new Set()
  let size = 0
  let sourceSize = 0
  for (const input of inputs) {
    signal.throwIfAborted()
    sourceSize += input.size
    if (sourceSize > 64 * 1024 ** 2 || clips.size >= 128) break
    const result = await readClip(root, input, signal).catch(() => null)
    signal.throwIfAborted()
    if (!result) continue
    const { psa, settings } = result
    const binding = actorXBinding(psa, skeleton)
    if (!binding) continue
    for (const clip of psa.clips.values()) {
      signal.throwIfAborted()
      if (duplicates.has(clip.name)) continue
      if (clips.has(clip.name)) {
        clips.delete(clip.name)
        duplicates.add(clip.name)
        continue
      }
      const bytes = clip.count * (psa.bones.size * 28 + 4)
      if (size + bytes > previewLimit || clips.size >= 128) break
      const tracks = actorXTracks(psa, clip, binding, settings, signal)
      if (!tracks) continue
      size += bytes
      clips.set(clip.name, tracks)
    }
  }
  if (!clips.size) return null
  const blocks = appendActorXAnimations(document, [...clips.values()], '')
  const buffer = document.buffers.at(-1)
  buffer.uri = 'data:application/octet-stream;base64,' + Buffer.concat(blocks, buffer.byteLength).toString('base64')
  return document
}
