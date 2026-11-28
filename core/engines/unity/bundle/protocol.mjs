import { isSerializedVersion } from '../serialized/header.mjs'
import { materialSource, meshMaterialSlots } from './material-protocol.mjs'
import { bundleMemberPattern } from './member.mjs'
import { animationReferences, animationSummary } from './animation-protocol.mjs'
import { maximumBundleOutput } from './budget.mjs'
import { bundleColliders } from './collision-protocol.mjs'

const issuePattern = /^unity-bundle-[a-z0-9-]{1,64}$/
const versionPattern = /^\d{1,4}\.\d{1,3}\.\d{1,4}[abfp]\d{1,4}$/
const pathIdPattern = /^-?\d{1,19}$/
export const bundleDecoderRevision = 24
const maximumDimension = 8192
const pixelDimension = value => Number.isInteger(value) && value >= 1 && value <= maximumDimension
const validCount = (value, max) => Number.isSafeInteger(value) && value > 0 && value <= max
const cropCoordinate = (value, length, limit = maximumDimension) => Number.isInteger(value) && value >= 0 && value + length <= limit
const uint = (value, maximum) => Number.isInteger(value) && value >= 0 && value <= maximum

function textureSampler(value) {
  const { filter, wrapU, wrapV, anisotropy, mipmaps } = value ?? {}
  return uint(filter, 2) && uint(wrapU, 3) && uint(wrapV, 3) && uint(anisotropy, 16) && typeof mipmaps === 'boolean'
    ? { filter, wrapU, wrapV, anisotropy, mipmaps } : null
}

function spriteSource(sprite, width, height) {
  if (typeof sprite?.texturePathId !== 'string' || !pathIdPattern.test(sprite.texturePathId)) return null
  const { texturePathId, x, y, packed } = sprite
  if (packed == null) return cropCoordinate(x, width) && cropCoordinate(y, height) ? { texturePathId, x, y } : null
  const { atlasPathId, width: cropWidth, height: cropHeight, offsetX, offsetY, rotation } = packed
  if (typeof atlasPathId !== 'string' || !pathIdPattern.test(atlasPathId) ||
      !pixelDimension(cropWidth) || !pixelDimension(cropHeight) || ![0, 1, 2, 3].includes(rotation) ||
      !cropCoordinate(x, cropWidth) || !cropCoordinate(y, cropHeight) ||
      !cropCoordinate(offsetX, cropWidth, width) || !cropCoordinate(offsetY, cropHeight, height)) return null
  return { texturePathId, x, y, packed: { atlasPathId, width: cropWidth, height: cropHeight, offsetX, offsetY, rotation } }
}

export function bundleResult(report, inspectOnly, serialized = false, dependencyCount = 0, outputLimit = maximumBundleOutput) {
  if (report?.protocol !== 1) return null
  if (report.status === 'failed') return typeof report.issue === 'string' && issuePattern.test(report.issue)
    ? { status: 'failed', issue: report.issue } : null
  if (report.status !== 'completed' || report.decoderRevision !== bundleDecoderRevision ||
      !(serialized ? isSerializedVersion(report.format) : [6, 7, 8].includes(report.format)) ||
      typeof report.unityVersion !== 'string' || !versionPattern.test(report.unityVersion) ||
      !Array.isArray(report.assets) || report.assets.length > 10_000) return null
  const classes = new Map()
  const textureSizes = new Map()
  const members = new Map()
  const assets = []
  let materialBudget = 8192
  let collisionBudget = 4096
  let decodedBytes = 0
  for (const [index, asset] of report.assets.entries()) {
    if (!asset || typeof asset.member !== 'string' || !bundleMemberPattern.test(asset.member) ||
        (serialized && asset.member !== 'input.assets') ||
        typeof asset.pathId !== 'string' || !pathIdPattern.test(asset.pathId) ||
        !Number.isInteger(asset.classId)) return null
    if (((asset.skin !== undefined || asset.clips !== undefined || asset.unboundClips !== undefined) && asset.classId !== 43) ||
        (asset.animation !== undefined && asset.classId !== 74) ||
        (asset.collision !== undefined && (asset.classId !== 43 || asset.skin !== undefined))) return null
    const sourceArchive = asset.sourceArchive ?? 0
    const memberKey = asset.member.toLowerCase()
    const previous = members.get(memberKey)
    if (!Number.isInteger(sourceArchive) || sourceArchive < 0 || sourceArchive > dependencyCount ||
        (serialized && sourceArchive !== 0) ||
        (previous && (previous.name !== asset.member || previous.sourceArchive !== sourceArchive))) return null
    const id = memberKey + ':' + asset.pathId
    if (classes.has(id)) return null
    classes.set(id, asset.classId)
    members.set(memberKey, { name: asset.member, sourceArchive })
    const { member, pathId, classId, status, issue, name, width, height, vertices, triangles, output,
      textureEncoding, textureStorage, textureColorSpace, sprite, audio } = asset
    const row = { member, pathId, classId, status, ...(sourceArchive && { sourceArchive }) }
    if (status === 'unsupported' && output === null && typeof issue === 'string' && issuePattern.test(issue)) {
      assets.push({ ...row, ...(typeof name === 'string' && name.length <= 160 && { name }), issue })
      continue
    }
    if (typeof name !== 'string' || name.length > 160 || issue !== null ||
        status !== (inspectOnly ? 'available' : 'decoded')) return null
    if (classId === 21 && asset.format === 'material' && output === null) {
      const material = materialSource(asset.material)
      if (!material || (materialBudget -= material.textures.length + 1 +
          (material.keywords?.length ?? 0) + (material.inactiveKeywords?.length ?? 0)) < 0) return null
      assets.push({ ...row, name, material, format: 'json' })
      continue
    }
    let format, metrics, size
    if ([28, 213].includes(classId) && asset.format === 'rgba' && pixelDimension(width) && pixelDimension(height) &&
        ['rgba32', 'dxt1', 'dxt5', 'bc4', 'bc5', 'bc7'].includes(textureEncoding) &&
        (textureStorage === 'inline' || textureStorage === (serialized ? 'companion' : 'bundle-member'))) {
      format = 'rgba'
      metrics = { width, height, textureEncoding, textureStorage }
      if (asset.sampler !== undefined) {
        if (classId !== 28 || !(metrics.sampler = textureSampler(asset.sampler))) return null
      }
      if (['bc4', 'bc5'].includes(textureEncoding) && textureColorSpace !== 'linear') return null
      if (textureColorSpace != null) {
        if (!['linear', 'srgb'].includes(textureColorSpace)) return null
        metrics.textureColorSpace = textureColorSpace
      }
      size = width * height * 4
      if (!inspectOnly && asset.bytes !== size) return null
      if (classId === 213) {
        metrics.sprite = spriteSource(sprite, width, height)
        if (!metrics.sprite) return null
      } else textureSizes.set(id, { width, height })
    } else if (classId === 43 && asset.format === 'glb' && validCount(vertices, 200_000) &&
        validCount(triangles, 200_000)) {
      format = 'glb'
      metrics = { vertices, triangles }
      if (asset.skin !== undefined) {
        const { joints, maxInfluences } = asset.skin ?? {}
        if (!validCount(joints, 1024) || !validCount(maxInfluences, Math.min(8, joints))) return null
        metrics.skin = { joints, maxInfluences }
      }
      if (asset.clips !== undefined && (!metrics.skin || !(metrics.clips = animationReferences(asset.clips)))) return null
      if (asset.unboundClips !== undefined) {
        if (!metrics.skin || !validCount(asset.unboundClips, 8192)) return null
        metrics.unboundClips = asset.unboundClips
      }
      if (asset.meshMaterials != null) {
        const slots = meshMaterialSlots(asset.meshMaterials)
        if (!slots || (materialBudget -= slots.slots?.length ?? 0) < 0) return null
        metrics.meshMaterials = slots
      }
      if (asset.collision !== undefined) {
        const collision = bundleColliders(asset.collision)
        if (!collision || (collisionBudget -= collision.shapes.length) < 0) return null
        metrics.collision = collision
      }
      size = asset.bytes
      if (!inspectOnly && (!validCount(size, 16 * 1024 ** 2) || size < 52)) return null
    } else if (classId === 74 && asset.format === 'clip') {
      const animation = animationSummary(asset.animation)
      if (!animation || (!inspectOnly && !validCount(asset.bytes, 8 * 1024 ** 2))) return null
      format = 'clip'
      metrics = { animation }
      size = asset.bytes
    } else if (classId === 83 && asset.format === 'wav' && [1, 2].includes(audio?.channels) &&
        validCount(audio.frames, 32 * 1024 ** 2 / 2) && Number.isInteger(audio.sampleRate) &&
        audio.sampleRate >= 4000 && audio.sampleRate <= 96000) {
      const { channels, sampleRate, frames } = audio
      format = 'wav'
      metrics = { audio: { channels, sampleRate, frames } }
      size = 44 + channels * frames * 2
      if (size > 32 * 1024 ** 2 || (!inspectOnly && asset.bytes !== size)) return null
    } else return null
    if (output !== (inspectOnly ? null : index)) return null
    if (!inspectOnly && (decodedBytes += size) > outputLimit) return null
    const product = inspectOnly ? {} : { file: output + '.' + format, size }
    assets.push({ ...row, name, ...metrics, ...product, format: format === 'rgba' ? 'png' : format })
  }
  const hasMember = name => members.get(name.toLowerCase())?.name === name
  const knownTarget = reference => !reference?.targetMember || hasMember(reference.targetMember)
  for (const { member, sprite, material, meshMaterials, clips, width, height } of assets) {
    if (clips?.some(clip => !hasMember(clip.member) || classes.get(clip.member.toLowerCase() + ':' + clip.pathId) !== 74)) return null
    if (material && (!knownTarget(material.shader) || material.textures.some(slot => !knownTarget(slot.texture)))) return null
    if (meshMaterials && ((meshMaterials.rendererMember && !hasMember(meshMaterials.rendererMember)) ||
        meshMaterials.slots?.some(reference => !knownTarget(reference)))) return null
    if (!sprite) continue
    const prefix = member.toLowerCase() + ':'
    const target = prefix + sprite.texturePathId
    const size = textureSizes.get(target)
    if (classes.get(target) !== 28 ||
        (sprite.packed && classes.get(prefix + sprite.packed.atlasPathId) !== 687078895)) return null
    if (size && (!cropCoordinate(sprite.x, sprite.packed?.width ?? width, size.width) ||
        !cropCoordinate(sprite.y, sprite.packed?.height ?? height, size.height))) return null
  }
  return { status: 'completed', format: report.format, unityVersion: report.unityVersion,
    decoderRevision: report.decoderRevision, assets }
}
