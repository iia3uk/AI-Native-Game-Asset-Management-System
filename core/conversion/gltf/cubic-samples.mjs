import { Quaternion } from 'three'

const maxInterval = 1 / 60
const valueTolerance = 0.0001
const rotationTolerance = 0.0005

export function sampleCubicTrack(input, output, limit, signal) {
  const { dimension, bytes } = output
  const count = input.item.count
  const rotation = dimension === 4
  if (input.dimension !== 1 || ![3, 4].includes(dimension) || count < 1 || output.item.count !== count * 3) return null
  const times = []
  const values = []
  const startRotation = new Quaternion()
  const endRotation = new Quaternion()
  const expectedRotation = new Quaternion()
  const actualRotation = new Quaternion()

  function vector(index, part) {
    const offset = (index * 3 + part) * dimension * 4
    return Array.from({ length: dimension }, (_, component) => bytes.readFloatLE(offset + component * 4))
  }

  function sample(time, value) {
    if (times.length >= limit) return false
    times.push(time)
    values.push(...value)
    return true
  }

  function difference(start, end, actual, t) {
    if (rotation) {
      startRotation.fromArray(start)
      endRotation.fromArray(end)
      expectedRotation.copy(startRotation).slerp(endRotation, t).normalize()
      return expectedRotation.angleTo(actualRotation.fromArray(actual))
    }
    return Math.max(...actual.map((value, i) => Math.abs(value - (start[i] + t * (end[i] - start[i])))))
  }

  let first = input.bytes.readFloatLE(0)
  let start = vector(0, 1)
  if (!Number.isFinite(first) || first < 0 || !start.every(Number.isFinite) ||
      (rotation && Math.abs(Math.hypot(...start) - 1) > 0.005)) return null
  if (!sample(first, start)) return { limited: true }
  for (let key = 1; key < count; key++) {
    signal?.throwIfAborted()
    const last = input.bytes.readFloatLE(key * 4)
    const end = vector(key, 1)
    const out = vector(key - 1, 2)
    const into = vector(key, 0)
    const duration = last - first
    if (!Number.isFinite(last) || duration <= 0 || ![...end, ...out, ...into].every(Number.isFinite) ||
        (rotation && Math.abs(Math.hypot(...end) - 1) > 0.005)) return null

    // The glTF tangents are derivatives per second. Quaternion samples need unit length.
    const evaluate = time => {
      const t = (time - first) / duration
      const square = t * t
      const cube = square * t
      const value = start.map((component, i) => (2 * cube - 3 * square + 1) * component +
        duration * (cube - 2 * square + t) * out[i] + (-2 * cube + 3 * square) * end[i] +
        duration * (cube - square) * into[i])
      if (!rotation) return value
      const length = Math.hypot(...value)
      return length > 0 ? value.map(component => component / length) : null
    }
    if (!refine(first, start, last, end)) return { limited: true }
    first = last
    start = end

    function refine(left, from, right, to) {
      const width = right - left
      if (width <= maxInterval) {
        const acceptable = [1 / 3, 2 / 3].every(fraction => {
          const value = evaluate(left + width * fraction)
          return value?.every(component => Number.isFinite(Math.fround(component))) &&
            difference(from, to, value, fraction) <= (rotation ? rotationTolerance : valueTolerance)
        })
        if (acceptable) return sample(right, to)
      }
      const middle = Math.fround(left + width / 2)
      if (middle <= left || middle >= right) return false
      const value = evaluate(middle)
      return value?.every(component => Number.isFinite(Math.fround(component))) &&
        refine(left, from, middle, value) && refine(middle, value, right, to)
    }
  }
  return { times, values }
}
