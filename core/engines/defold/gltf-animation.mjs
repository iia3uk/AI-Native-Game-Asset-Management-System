import { sampleCubicTrack } from '../../conversion/gltf/cubic-samples.mjs'
import { IndexInputError } from '../../index/index-errors.mjs'
import { readGltfBuffer } from './gltf-document.mjs'

const pathTypes = new Map([['translation', 'VEC3'], ['rotation', 'VEC4'], ['scale', 'VEC3']])
const dimensions = { SCALAR: 1, VEC3: 3, VEC4: 4 }
const maxSamples = 200_000
const unsupported = () => new IndexInputError(
  'Не удалось подготовить кубические кривые анимации glTF для Defold.', { code: 'defold-animation-layout' })

async function animationAccessor(source, id, type, countLimit) {
  const { document } = source
  const item = document.accessors?.[id]
  const view = document.bufferViews?.[item?.bufferView]
  const dimension = dimensions[type]
  const relative = item?.byteOffset ?? 0
  const base = view?.byteOffset ?? 0
  if (!view || view.byteStride !== undefined || view.extensions?.EXT_meshopt_compression || item.type !== type ||
    item.componentType !== 5126 || item.sparse || item.normalized || !Number.isInteger(item.count) ||
    item.count < 1 || item.count > countLimit || !Number.isSafeInteger(relative) || relative < 0 ||
    !Number.isSafeInteger(base) || base < 0 || !Number.isSafeInteger(view.byteLength) ||
    (relative + base) % 4 || relative + item.count * dimension * 4 > view.byteLength) throw unsupported()
  const bytes = await readGltfBuffer(source, view.buffer, base + relative, item.count * dimension * 4)
  if (!bytes) throw unsupported()
  return { bytes, item, dimension }
}

function floatBuffer(values) {
  const bytes = Buffer.allocUnsafe(values.length * 4)
  values.forEach((value, i) => bytes.writeFloatLE(value, i * 4))
  return bytes
}

function cubicTracks(animation) {
  const required = new Map()
  for (const channel of animation.channels ?? []) {
    const sampler = animation.samplers?.[channel.sampler]
    if (sampler?.interpolation !== 'CUBICSPLINE') continue
    const type = pathTypes.get(channel.target?.path)
    if (type) {
      const prior = required.get(sampler)
      if (prior && prior !== type) throw unsupported()
      required.set(sampler, type)
    }
  }
  if ([...(animation.channels ?? [])].some(channel => channel.target?.path === 'weights' &&
    required.has(animation.samplers?.[channel.sampler]))) throw unsupported()
  return required
}

export async function prepareDefoldAnimation(source, append, signal) {
  let count = 0
  let total = 0
  for (const animation of source.document.animations ?? []) {
    for (const [sampler, type] of cubicTracks(animation)) {
      signal.throwIfAborted()
      if (++count > 1024 || total >= maxSamples) throw unsupported()
      const input = await animationAccessor(source, sampler.input, 'SCALAR', maxSamples - total)
      const output = await animationAccessor(source, sampler.output, type, input.item.count * 3)
      const samples = sampleCubicTrack(input, output, maxSamples - total, signal)
      if (!samples || samples.limited) throw unsupported()
      const { times, values } = samples
      total += times.length
      sampler.input = append({ bytes: floatBuffer(times), componentType: 5126, count: times.length,
        type: 'SCALAR', min: [times[0]], max: [times.at(-1)] })
      sampler.output = append({ bytes: floatBuffer(values), componentType: 5126, count: times.length, type })
      sampler.interpolation = 'LINEAR'
    }
  }
  return count ? { tracks: count, keys: total } : null
}
