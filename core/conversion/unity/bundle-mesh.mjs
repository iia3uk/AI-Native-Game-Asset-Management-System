import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { convertBatchModel } from '../../engines/blender/batch.mjs'
import { modelArtifact } from '../artifacts.mjs'
import { bundleIdentity } from './bundle-names.mjs'
import { applyBundleMaterials } from './materials/bundle-glb.mjs'
import { unityAnimationFbxInput } from './animation/fbx-input.mjs'
import { saveBundleCollision } from './bundle-collision.mjs'

async function exportFbx(artifact, relative, stage, store, options, { materials, animated }, signal) {
  const format = 'fbx'
  if (!options.blender) return { format, status: 'requires-tool', issue: 'blender-unavailable' }
  if (options.deadline.aborted) return { format, status: 'failed', issue: 'batch-time-limit' }
  const space = await store.preflight(512 * 1024 ** 2)
  if (space) return { format, status: 'failed', issue: space }
  const workspace = await mkdtemp(join(stage, 'fbx-'))
  try {
    let conversion
    try {
      // Blender translates the cubic glTF handles on import. Bake from the original spline before it does.
      const input = animated ? await unityAnimationFbxInput(store.root, artifact, workspace, options.signal) :
        { source: join(store.root, artifact.path), root: store.root }
      if (input.issue) return { format, status: 'failed', issue: input.issue }
      conversion = await convertBatchModel(options.blender, {
        ...input, workspace, formats: [format],
        unityMaterials: materials?.channels?.some(channel => channel !== 'baseColor'), signal: options.signal,
      })
    } catch (error) {
      signal?.throwIfAborted()
      if (!options.deadline.aborted) throw error
      return { format, status: 'failed', issue: 'batch-time-limit' }
    }
    const result = conversion.error ?? conversion.outputs?.fbx
    const file = result === 'written' && await modelArtifact(workspace, 'model.fbx', format, signal)
    if (!file) return { format, status: 'failed', issue: !result || result === 'written' ? 'invalid-converter-output' : result }
    const issues = ['fbx-occlusion-unsupported', 'fbx-texture-sampling', 'fbx-material-channel-unavailable', 'fbx-animation-sampling-unsupported']
      .filter(issue => Array.isArray(conversion.issues) && conversion.issues.includes(issue))
    if (materials?.alphaCutout) issues.push('fbx-alpha-cutoff')
    if (materials?.alphaBlend) issues.push('fbx-alpha-blend-model')
    if (materials?.doubleSided) issues.push('fbx-double-sided-model')
    if (materials?.specular) issues.push('fbx-specular-model')
    if (materials?.secondaryUv) issues.push('fbx-secondary-uv-binding')
    if (materials?.unlit) issues.push('fbx-unlit-shading')
    if (materials?.channels?.some(channel => channel === 'detailColor' || channel === 'detailNormal' ||
        channel === 'detailRoughness')) issues.push('fbx-detail-baked')
    return await store.save(relative, file, { format, status: 'converted', method: 'blender', converterVersion: conversion.version,
      ...(issues.length && { issues }) })
  } finally {
    await rm(workspace, { recursive: true, force: true, maxRetries: 3 })
  }
}

export async function saveBundleMesh(asset, stage, store, { method, converterVersion }, fbx, { objects, budget }, signal) {
  const { file: staged, size, collision, ...entry } = asset
  let file = await modelArtifact(stage, staged, 'glb', signal)
  if (!file || file.info.size !== size) return { ...entry, status: 'failed', issue: 'unity-bundle-mesh-output' }
  const materials = entry.meshMaterials && await applyBundleMaterials(file, entry, store.root, objects, budget, signal)
  const materialPreview = materials?.status
  if (materialPreview === 'bound' || materialPreview === 'partial') {
    file = await modelArtifact(stage, staged, 'glb', signal)
    if (!file) return { ...entry, status: 'failed', issue: 'unity-bundle-mesh-output' }
  }
  const { id, label } = bundleIdentity(entry)
  const filename = label ? 'Mesh-' + label : 'Mesh'
  const artifact = await store.save('Previews/' + id + '/' + filename + '.glb', file, {
    status: 'converted', format: 'glb', method: method + (entry.skin ? '-skinned-mesh' : '-static-mesh'), converterVersion,
  })
  const outputs = []
  if (artifact.status === 'converted' && fbx) {
    outputs.push(await exportFbx(artifact, 'Models/' + id + '/' + filename + '.fbx', stage, store, fbx,
      { materials, animated: !!entry.clips?.length }, signal))
  }
  if (artifact.status === 'converted' && collision) {
    outputs.push(await saveBundleCollision(entry, id, collision, stage, store, { method, converterVersion }, signal))
  }
  return { ...entry, id, status: artifact.status, artifact, ...(materialPreview && { materialPreview }),
    ...(outputs.some(file => file.role === 'collision-shapes' && !file.path) && { collisionIssue: 'unity-bundle-collision-output' }),
    ...(materials?.issues?.length && { materialIssues: materials.issues }),
    ...(materials?.channels?.length && { materialChannels: materials.channels }),
    ...(outputs.length && { exports: outputs }) }
}
