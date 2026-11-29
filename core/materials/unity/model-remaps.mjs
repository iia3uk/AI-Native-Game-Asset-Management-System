import { unityCollection, unityReference, unquote } from './yaml.mjs'

const importer = /^ModelImporter:[ \t]*\r?\n/m
const material = /^      type:[ \t]*UnityEngine(?:\.[\w.]+)?:Material[ \t]*\r?$/m

export function unityModelRemaps(meta) {
  const start = importer.exec(meta)
  if (!start) return null
  const body = meta.slice(start.index + start[0].length).split(/^[^ \t\r\n]/m, 1)[0]
  const external = unityCollection(body, 'externalObjects')
  const slots = []
  for (const block of external.split(/^  - first:[ \t]*\r?\n/m).slice(1)) {
    if (!material.test(block)) continue
    if (slots.length >= 128) return { slots: [], limited: true }
    const name = unquote(/^      name:[ \t]*([^\r\n]*)/m.exec(block)?.[1] ?? '')
    const reference = unityReference(/^    second:[ \t]*([^\r\n]*)/m.exec(block)?.[1])
    slots.push({ name, reference })
  }
  return slots.length ? { slots } : null
}
