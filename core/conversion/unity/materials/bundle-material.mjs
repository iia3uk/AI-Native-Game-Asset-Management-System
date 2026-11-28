import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileInfo } from '../../../files/asset-files.mjs'
import { bundleIdentity } from '../bundle-names.mjs'
import { standardSlotActive, standardSlotRoles } from './standard-slots.mjs'
import { standardDetailUv } from './detail-slots.mjs'
import { bundleSurface } from './bundle-surface.mjs'
import { urpSlotActive, urpSlotRoles } from './urp-lit.mjs'
import { simpleLitSlotActive, simpleLitSlotRoles } from './urp-simple-lit.mjs'
import { hdrpDetailUv, hdrpSlotActive, hdrpSlotRoles, hdrpUv } from './hdrp-lit.mjs'
import { unlitBindingActive, unlitBindingRoles, unlitProfile } from './unlit-profile.mjs'

export const bundleObjectKey = (member, pathId) => member + ':' + pathId

export function bundlePointer(member, reference) {
  if (!reference) return null
  const target = reference.targetMember ?? (reference.fileId === 0 ? member : null)
  return target ? { member: target, pathId: reference.pathId } : null
}

export function bundleTarget(objects, member, reference, classId) {
  const pointer = bundlePointer(member, reference)
  if (!pointer) return null
  const target = objects.get(bundleObjectKey(pointer.member, pointer.pathId))
  return target?.classId === classId && target.status === 'converted' && target.artifact?.path ? target : null
}

export async function saveBundleMaterial(asset, stage, store, decoder, objects, signal) {
  const { id, label } = bundleIdentity(asset)
  const { profile, shader, shaderName, numbers, color, keywords, inactiveKeywords, emissionColor, specularColor,
    mainTransform, baseColor, baseTransform, detailTransform, vectors } = asset.material
  const active = new Set(keywords)
  const simple = profile === 'urp-simple-lit'
  const urp = simple || profile === 'urp-lit'
  const hdrp = profile === 'hdrp-lit'
  const standard = profile === 'standard' || profile === 'standard-specular'
  const unlit = unlitProfile(profile)
  const surface = bundleSurface(asset.material)
  const slotActive = hdrp ? hdrpSlotActive : simple ? simpleLitSlotActive : urp ? urpSlotActive : standardSlotActive
  const slotRoles = hdrp ? hdrpSlotRoles : simple ? simpleLitSlotRoles : urp ? urpSlotRoles : standardSlotRoles
  const textures = asset.material.textures.map(binding => {
    const target = bundleTarget(objects, asset.member, binding.texture, 28)
    const status = target ? 'resolved' : bundlePointer(asset.member, binding.texture) ? 'missing' : 'external'
    const roles = unlit ? unlitBindingRoles(asset.material, binding.property, surface) : slotRoles(asset.material, binding.property, active)
    const activeSlot = unlit ? unlitBindingActive(asset.material, binding.property, active) : slotActive(binding.property, active)
    const enabled = unlit || profile && keywords && (roles.length || (urp || hdrp) && !activeSlot) ? activeSlot : null
    let texCoord = null
    if (enabled && (unlit || urp)) texCoord = 0
    if (enabled && standard) {
      texCoord = ['_DetailAlbedoMap', '_DetailNormalMap'].includes(binding.property) ? standardDetailUv(asset.material) : 0
    }
    if (enabled && hdrp) {
      texCoord = binding.property === '_DetailMap' ? hdrpDetailUv(asset.material, active) :
        hdrpUv(asset.material, active, binding.property === '_EmissiveColorMap')
    }
    return { ...binding, roles, ...(enabled !== null && { active: enabled }), ...(texCoord !== null && { texCoord }), status, ...(target && {
      target: { path: target.artifact.path, sha256: target.artifact.sha256, colorSpace: target.textureColorSpace ?? null,
        ...(target.sampler && { sampler: target.sampler }) },
    }) }
  })
  const document = { version: 1, source: { member: asset.member, pathId: asset.pathId }, name: asset.name,
    shader, profile, numbers, color, ...(shaderName && { shaderName }), ...(keywords && { keywords }),
    ...(inactiveKeywords && { inactiveKeywords }), ...(emissionColor && { emissionColor }), ...(specularColor && { specularColor }),
    ...(surface && { surface }), ...(baseColor && { baseColor }), ...(baseTransform && { baseTransform }),
    ...(detailTransform && { detailTransform }), ...(vectors && { vectors }),
    ...(unlit && { shadingModel: 'unlit' }),
    ...(mainTransform && { mainTransform }), textures }
  const staged = join(stage, id + '.json')
  await writeFile(staged, JSON.stringify(document, null, 2) + '\n', { flag: 'wx', signal })
  const artifact = await store.save('Materials/' + id + '/Material' + (label ? '-' + label : '') + '.json',
    await fileInfo(stage, staged), { status: 'converted', format: 'json',
      method: decoder.method + '-material-bindings', converterVersion: decoder.converterVersion })
  return { ...asset, id, status: artifact.status, artifact }
}
