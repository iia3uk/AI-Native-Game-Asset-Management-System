import { referencedUnityText, requirePrefab } from '../documents.mjs'
import { animationLayout, animationReference } from './component.mjs'
import { readTextClip } from './clip.mjs'

function floatBuffer(values) {
  const bytes = Buffer.allocUnsafe(values.length * 4)
  values.forEach((value, i) => bytes.writeFloatLE(value, i * 4))
  return bytes
}

function targetNode(children, owner, path) {
  if (!path) return owner
  let node = owner
  for (const name of path.split('/')) {
    node = children[node]?.get(name)
    requirePrefab(node != null, animationReference)
  }
  return node
}

export async function prefabAnimations(document, hierarchy, root, sources, accessor, signal) {
  const children = hierarchy.map(() => new Map())
  for (const [index, { name, parentIndex }] of hierarchy.entries()) {
    if (parentIndex === null) continue
    const family = children[parentIndex]
    family.set(name, family.has(name) ? null : index)
  }
  const animations = []
  const names = new Set()
  let keyBudget = 100_000
  for (const [owner, node] of hierarchy.entries()) {
    if (!node.active) continue
    for (const ref of node.clips ?? []) {
      signal.throwIfAborted()
      requirePrefab(animations.length < 32, animationLayout)
      const text = await referencedUnityText(root, sources, ref, '.anim', animationReference, signal)
      const { name, tracks } = readTextClip(text, ref.fileID)
      requirePrefab(!names.has(name), animationReference)
      names.add(name)
      const samplers = []
      const channels = []
      const used = new Set()
      for (const track of tracks) {
        const { times, values, path, dimension } = track
        const target = targetNode(children, owner, track.nodePath)
        const key = target + ':' + path
        requirePrefab(!used.has(key), animationReference)
        requirePrefab((keyBudget -= times.length) >= 0, animationLayout)
        used.add(key)
        const input = accessor({ buffer: floatBuffer(times), count: times.length, componentType: 5126,
          type: 'SCALAR', min: [times[0]], max: [times.at(-1)] })
        const output = accessor({ buffer: floatBuffer(values), count: times.length * 3, componentType: 5126,
          type: 'VEC' + dimension })
        channels.push({ sampler: samplers.push({ input, output, interpolation: 'CUBICSPLINE' }) - 1,
          target: { node: target, path } })
      }
      animations.push({ name, samplers, channels })
    }
  }
  if (animations.length) document.animations = animations
}
