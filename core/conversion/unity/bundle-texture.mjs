import { join } from 'node:path'
import { fileInfo } from '../../files/asset-files.mjs'
import { unityPreviewSide, unityTexturePreviewPath } from '../../packages/unity/bundle/texture-preview.mjs'
import { bundleIdentity } from './bundle-names.mjs'
import { writeUnityTexturePng } from './texture-png.mjs'

export async function saveBundleTexture(asset, stage, store, { method, converterVersion }, signal) {
  const { file: staged, size: pixelBytes, ...entry } = asset
  const source = await fileInfo(stage, staged)
  if (!source || source.info.size !== pixelBytes) return { ...entry, status: 'failed', issue: 'unity-bundle-texture-size' }
  const { id, label } = bundleIdentity(entry)
  const target = join(stage, id + '.png')
  if (!await writeUnityTexturePng(stage, source, target, entry, signal)) {
    return { ...entry, status: 'failed', issue: 'unity-bundle-texture-size' }
  }
  const kind = entry.sprite ? 'Sprite' : 'Texture'
  const filename = kind + (label ? '-' + label : '') + '.png'
  const artifact = await store.save('Textures/' + id + '/' + filename, await fileInfo(stage, target), {
    status: 'converted', format: 'png', method: method + '-' +
      (entry.sprite ? 'sprite-' : '') + entry.textureEncoding, converterVersion,
  })
  const largestSide = Math.max(entry.width, entry.height)
  if (artifact.status !== 'converted' || largestSide <= 2048) return { ...entry, id, status: artifact.status, artifact }
  const previewDimensions = { width: Math.max(1, Math.round(entry.width * unityPreviewSide / largestSide)),
    height: Math.max(1, Math.round(entry.height * unityPreviewSide / largestSide)) }
  const stagedPreview = join(stage, id + '.preview')
  if (!await writeUnityTexturePng(stage, source, stagedPreview, entry, signal, previewDimensions)) {
    return { ...entry, id, status: artifact.status, artifact, previewIssue: 'unity-bundle-texture-size' }
  }
  const preview = await store.save(unityTexturePreviewPath(id), await fileInfo(stage, stagedPreview), {
    status: 'converted', format: 'png', method: method + '-texture-preview', converterVersion,
  })
  return { ...entry, id, status: artifact.status, artifact, ...(preview.path
    ? { preview: preview.path, previewHash: preview.sha256, previewDimensions } : { previewIssue: preview.issue }) }
}
