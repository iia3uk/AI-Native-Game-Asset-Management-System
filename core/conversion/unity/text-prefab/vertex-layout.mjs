import { unityCollection } from '../../../materials/unity/yaml.mjs'
import { requirePrefab } from './documents.mjs'

export const meshLayout = 'unity-prefab-mesh-layout'
export const coordinateLimit = 1e8
export const hex = value => value?.length && value.length % 2 === 0 && !/[^a-f\d]/i.test(value) ? Buffer.from(value, 'hex') : null
export const integer = value => /^\d{1,10}$/.test(value ?? '') ? Number(value) : NaN

const formats = new Map([[0, 4], [2, 1], [4, 2], [6, 1], [8, 2], [10, 4]])

export function readVertexLayout(body) {
  const data = unityCollection(body, 'm_VertexData')
  const raw = hex(/^    _typelessdata:[ \t]*([a-f\d]+)[ \t]*\r?$/im.exec(data)?.[1])
  const count = integer(/^    m_VertexCount:[ \t]*(\d+)\r?$/m.exec(data)?.[1])
  requirePrefab(raw && /^    serializedVersion: 3\r?$/m.test(data) && count > 0 && count <= 100_000 &&
    integer(/^    m_DataSize:[ \t]*(\d+)\r?$/m.exec(data)?.[1]) === raw.length, meshLayout)
  const section = unityCollection(data, 'm_Channels')
  const matches = [...section.matchAll(/^    - stream: (\d+)\r?\n      offset: (\d+)\r?\n      format: (\d+)\r?\n      dimension: (\d+)[ \t]*\r?$/gm)]
  requirePrefab(matches.length === 14 && matches.length === [...section.matchAll(/^    - /gm)].length &&
    Number(matches[0][4]) === 3, meshLayout)
  const streams = new Map()
  const channels = new Map()
  for (const [attribute, [, stream, offset, format, dimension]] of matches.entries()) {
    const [group, at, type, size] = [stream, offset, format, dimension].map(Number)
    if (!size) continue
    const width = formats.get(type)
    requirePrefab(width && group < 4 && at < 256 && size <= 4, meshLayout)
    const channel = { offset: at, format: type, dimension: size, width }
    if (!streams.has(group)) streams.set(group, [])
    streams.get(group).push(channel)
    channels.set(attribute, channel)
  }
  let start = 0
  for (let index = 0; index < streams.size; index++) {
    const fields = streams.get(index)
    requirePrefab(fields, meshLayout)
    fields.sort((a, b) => a.offset - b.offset)
    let stride = 0
    for (const channel of fields) {
      requirePrefab(channel.offset === stride, meshLayout)
      stride += channel.width * channel.dimension
    }
    requirePrefab(stride <= 256 && start + stride * count <= raw.length, meshLayout)
    for (const channel of fields) Object.assign(channel, { start, stride })
    start += stride * count
    if (index < streams.size - 1) start = Math.ceil(start / 16) * 16
  }
  requirePrefab(raw.length - start < 16, meshLayout)
  return { raw, count, channels }
}
