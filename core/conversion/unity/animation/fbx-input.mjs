import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileInfo } from '../../../files/asset-files.mjs'
import { readVerifiedFile } from '../../../files/read-verified.mjs'
import { encodeGlb } from '../../glb.mjs'
import { bundleGlbParts } from '../bundle-glb-parts.mjs'
import { animationAccessor } from './accessor.mjs'
import { sampleCubicTrack } from '../../gltf/cubic-samples.mjs'

const sampleLimit = 262144
const invalid = 'unity-bundle-animation-fbx-input'

export async function unityAnimationFbxInput(root, artifact, workspace, signal) {
  const file = await fileInfo(root, artifact.path)
  if (!file || file.info.size !== artifact.size) return { issue: invalid }
  const changed = () => new Error('Unity preview artifact changed.')
  const { prefix, hash } = await readVerifiedFile(root, file, { capture: artifact.size, signal, changed })
  if (hash !== artifact.sha256) throw changed()
  const model = bundleGlbParts(prefix)
  if (!model || model.document.buffers?.length !== 1 || !Array.isArray(model.document.animations) ||
      !Array.isArray(model.document.accessors) || !Array.isArray(model.document.bufferViews) ||
      model.data.length % 4 !== 0) return { issue: invalid }
  const { document, data } = model
  const buffers = [data]
  let size = data.length
  let remaining = sampleLimit
  for (const animation of document.animations) {
    for (const sampler of animation.samplers) {
      if (sampler.interpolation !== 'CUBICSPLINE') continue
      signal?.throwIfAborted()
      const input = animationAccessor(model, sampler.input)
      const output = animationAccessor(model, sampler.output)
      if (!input || !output) return { issue: invalid }
      const samples = sampleCubicTrack(input, output, remaining, signal)
      if (!samples) return { issue: invalid }
      if (samples.limited) return { issue: 'unity-bundle-animation-fbx-sample-limit' }
      remaining -= samples.times.length
      sampler.input = append(samples.times, 'SCALAR', samples.times.length, input.item)
      sampler.output = append(samples.values, output.item.type, samples.times.length)
      sampler.interpolation = 'LINEAR'
    }
  }
  if (remaining === sampleLimit) return { root, source: file.path }
  document.buffers[0].byteLength = size
  const source = join(workspace, 'animation-input.glb')
  await writeFile(source, encodeGlb(document, buffers, size), { signal, flag: 'wx' })
  return { root: workspace, source }

  function append(samples, type, count, range) {
    const bytes = Buffer.alloc(samples.length * 4)
    samples.forEach((value, index) => bytes.writeFloatLE(value, index * 4))
    document.accessors.push({ bufferView: document.bufferViews.length, componentType: 5126, type, count,
      ...(range && { min: range.min, max: range.max }) })
    document.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.length })
    buffers.push(bytes)
    size += bytes.length
    return document.accessors.length - 1
  }
}
