import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { bundleObjectKey } from '../materials/bundle-material.mjs'
import { fileInfo } from '../../../files/asset-files.mjs'
import { readVerifiedFile } from '../../../files/read-verified.mjs'
import { encodeGlb } from '../../glb.mjs'
import { bundleGlbParts } from '../bundle-glb-parts.mjs'
import { animationAccessor } from './accessor.mjs'

function clipGlb({ document, data }, index) {
  const animation = document.animations?.[index]
  const skin = document.skins?.[0]
  if (!animation || !skin || !Array.isArray(document.nodes) || document.buffers?.length !== 1) return null
  const accessors = []
  const bufferViews = []
  const binary = []
  const mapped = new Map()
  let size = 0
  const samplers = animation.samplers.map(({ input, output, interpolation }) => ({
    input: copy(input), output: copy(output), interpolation,
  }))
  if (samplers.some(sampler => sampler.input < 0 || sampler.output < 0)) return null
  const { joints, skeleton } = skin
  const nodes = document.nodes.map(({ mesh, skin, ...node }) => node)
  const result = {
    asset: { version: '2.0', generator: 'Asset Viewer Unity animation' },
    scene: document.scene, scenes: document.scenes, nodes,
    skins: [{ joints, skeleton }],
    animations: [{ ...animation, samplers }],
    buffers: [{ byteLength: size }], accessors, bufferViews,
  }
  return encodeGlb(result, binary, size)

  function copy(index) {
    if (mapped.has(index)) return mapped.get(index)
    const accessor = animationAccessor({ document, data }, index)
    if (!accessor || size + accessor.bytes.length > 8 * 1024 ** 2) return -1
    const { item, bytes } = accessor
    const { byteOffset, bufferView, ...rest } = item
    accessors.push({ ...rest, bufferView: bufferViews.length })
    bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.length })
    binary.push(bytes)
    size += bytes.length
    mapped.set(index, accessors.length - 1)
    return accessors.length - 1
  }
}

export async function saveClipPreviews(assets, stage, store, decoder, signal) {
  const meshes = new Map()
  for (const model of assets) {
    if (!model.artifact?.path) continue
    for (const [index, item] of (model.clips ?? []).entries()) {
      const key = bundleObjectKey(item.member, item.pathId)
      meshes.set(key, meshes.has(key) ? null : { model, index })
    }
  }
  const previews = new Map()
  for (const [index, clip] of assets.entries()) {
    const binding = clip.artifact?.path && meshes.get(bundleObjectKey(clip.member, clip.pathId))
    if (!clip.animation || !binding) continue
    if (!previews.has(binding.model)) previews.set(binding.model, [])
    previews.get(binding.model).push({ clip, index, animation: binding.index })
  }
  for (const [model, clips] of previews) {
    signal?.throwIfAborted()
    const artifact = model.artifact
    const file = await fileInfo(store.root, artifact.path)
    if (!file || file.info.size !== artifact.size) throw new Error('Unity preview artifact changed.')
    const changed = () => new Error('Unity preview artifact changed.')
    const { prefix, hash } = await readVerifiedFile(store.root, file, { capture: artifact.size, signal, changed })
    if (hash !== artifact.sha256) throw changed()
    const source = bundleGlbParts(prefix)
    for (const { clip, index, animation } of clips) {
      const bytes = source && clipGlb(source, animation)
      if (!bytes) continue
      const path = clip.artifact.path.slice(0, -5) + '.glb'
      const temporary = join(stage, clip.id + '-animation.glb')
      await writeFile(temporary, bytes, { signal, flag: 'wx' })
      const preview = await store.save(path, await fileInfo(stage, temporary), { status: 'converted', format: 'glb',
        role: 'skeleton-animation', method: decoder.method + '-skeleton-animation', converterVersion: decoder.converterVersion })
      assets[index] = { ...clip, exports: [preview] }
    }
  }
}
