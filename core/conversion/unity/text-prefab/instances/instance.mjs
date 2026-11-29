import { unityField, unityReference, unquote } from '../../../../materials/unity/yaml.mjs'
import { requirePrefab } from '../documents.mjs'

export const instanceLayout = 'unity-prefab-instance-layout'
export const instanceReference = 'unity-prefab-instance-reference'
export const instanceOverride = 'unity-prefab-instance-override'

const externalObject = /^\{fileID: -?\d{1,20}, guid: [a-f\d]{32}, type: [23]\}$/i
export const assetReference = value => externalObject.test(value ?? '') ? unityReference(value) : null
const localObject = value => /^\{fileID: (-?\d{1,20})\}$/.exec(value ?? '')?.[1]

function readOverrides(lines) {
  requirePrefab(lines.length % 4 === 0 && lines.length <= 512 * 4, instanceLayout)
  const overrides = []
  for (let i = 0; i < lines.length; i += 4) {
    const [targetLine, pathLine, valueLine, objectLine] = lines.slice(i, i + 4)
    const target = assetReference(/^    - target: (.*)$/.exec(targetLine)?.[1])
    const property = /^      propertyPath: (.+)$/.exec(pathLine)?.[1]
    const value = /^      value:[ \t]*(.*)$/.exec(valueLine)?.[1]
    const object = /^      objectReference: (.+)$/.exec(objectLine)?.[1]
    requirePrefab(target && target.fileID !== '0' && property && property.length <= 200 &&
      value !== undefined && value.length <= 180 && object && (object === '{fileID: 0}' || assetReference(object)),
    instanceLayout)
    overrides.push({ target, property: unquote(property), value, object })
  }
  return overrides
}

export function readPrefabInstance(body) {
  requirePrefab(body.startsWith('PrefabInstance:') && unityField(body, 'serializedVersion') === '2', instanceLayout)
  const source = assetReference(unityField(body, 'm_SourcePrefab'))
  requirePrefab(source?.fileID === '100100000', instanceReference)
  const lines = body.trimEnd().split(/\r?\n/)
  const header = lines.indexOf('  m_Modification:')
  requirePrefab(header === 3 && /^  m_ObjectHideFlags: \d+$/.test(lines[1]) &&
    lines[2] === '  serializedVersion: 2' && /^    serializedVersion: [23]$/.test(lines[header + 1] ?? ''), instanceLayout)
  const parent = localObject(/^    m_TransformParent: (.+)$/.exec(lines[header + 2] ?? '')?.[1])
  const list = /^    m_Modifications:(?: (\[\]))?$/.exec(lines[header + 3] ?? '')
  requirePrefab(parent && list, instanceLayout)
  let end = header + 4
  while (/^ {4}[- ]/.test(lines[end] ?? '')) end++
  requirePrefab(!list[1] || end === header + 4, instanceLayout)
  const structural = lines.slice(end, -1)
  requirePrefab(lines.at(-1) === '  m_SourcePrefab: ' + unityField(body, 'm_SourcePrefab') &&
    new Set(structural).size === structural.length && structural.every(line =>
    /^    m_(?:RemovedComponents|RemovedGameObjects|AddedGameObjects|AddedComponents): \[\]$/.test(line)),
  instanceOverride)
  return { source, parent, overrides: readOverrides(lines.slice(header + 4, end)) }
}

export function readStrippedObject({ type, body }) {
  const lines = body.trimEnd().split(/\r?\n/)
  const ref = assetReference(unityField(body, 'm_CorrespondingSourceObject'))
  const instance = localObject(unityField(body, 'm_PrefabInstance'))
  requirePrefab(lines.length === 4 &&
    lines.slice(1).every(line => /^  m_(?:CorrespondingSourceObject|PrefabInstance|PrefabAsset): /.test(line)) &&
    ref && ref.fileID !== '0' && instance && instance !== '0' &&
    localObject(unityField(body, 'm_PrefabAsset')) === '0', instanceLayout)
  return { ref, instance, type, kind: lines[0] }
}
