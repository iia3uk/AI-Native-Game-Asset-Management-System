import { posix } from 'node:path'
import { fileInfo, readBoundedText } from '../files/asset-files.mjs'
import { embeddedPng } from '../files/png-structure.mjs'
import { readVerifiedFile } from '../files/read-verified.mjs'
import { packageHashPattern } from '../packages/source.mjs'
import { unityPreviewSide, unityTexturePreviewPath } from '../packages/unity/bundle/texture-preview.mjs'

const texturePath = /^(?:(.*)\/)?Textures\/([a-f\d]{32})\/(?:Texture|Sprite)(?:-[^/]+)?\.png$/u
const textureId = /^[a-f\d]{32}$/u
const maxBytes = 5 * 1024 ** 2
const previewDimension = size => Number.isSafeInteger(size) && size > 0 && size <= unityPreviewSide

export async function attachUnityTexturePreviews(root, folderId, files) {
  const prefixes = new Set()
  for (const path of files.keys()) {
    const match = texturePath.exec(path)
    if (match) prefixes.add(match[1] ?? '')
  }
  const previews = new Map()
  for (const prefix of [...prefixes].slice(0, 128)) {
    const content = await readBoundedText(root, posix.join(prefix, 'manifest.json'), 16 * 1024 ** 2)
    let manifest
    try { manifest = JSON.parse(content) } catch { continue }
    if (!['assetstools-unityfs', 'assetstools-unity-serialized'].includes(manifest?.method) ||
        !packageHashPattern.test(manifest.source?.sha256 ?? '') ||
        !Array.isArray(manifest.assets) || manifest.assets.length > 10_000) continue
    for (const asset of manifest.assets) {
      const { id, artifact, preview, previewHash, previewDimensions } = asset ?? {}
      const { width, height } = previewDimensions ?? {}
      if (![28, 213].includes(asset?.classId) || asset.status !== 'converted' || typeof id !== 'string' || !textureId.test(id) ||
          typeof artifact?.path !== 'string' ||
          !artifact.path.startsWith('Textures/' + id + '/') || texturePath.exec(artifact.path)?.[2] !== id) continue
      const file = files.get(posix.join(prefix, artifact.path))
      if (file?.kind !== 'image' || file.size !== artifact.size) continue
      if (asset.previewIssue && Math.max(asset.width, asset.height) > 2048) {
        file.preview = null
        file.previewIssue = 'unity-texture-preview-unavailable'
      }
      if (preview !== unityTexturePreviewPath(id) || !packageHashPattern.test(previewHash ?? '') ||
          !previewDimension(width) || !previewDimension(height)) continue
      previews.set(file.id, { path: posix.join(prefix, preview), hash: previewHash, width, height })
      file.preview = '/local-texture-previews/' + folderId + '/' + file.id
      file.previewDimensions = { width, height }
    }
  }
  return previews
}

export async function readUnityTexturePreview(root, { path, hash, width, height }) {
  const file = await fileInfo(root, path)
  if (!file?.info.size || file.info.size > maxBytes) return null
  const changed = () => new Error('Unity texture preview changed.')
  try {
    const content = await readVerifiedFile(root, file, { capture: file.info.size, changed })
    if (content.hash !== hash) return null
    const png = embeddedPng(content.prefix, 0)
    return png?.end === file.info.size && png.width === width && png.height === height ? content.prefix : null
  } catch { return null }
}
