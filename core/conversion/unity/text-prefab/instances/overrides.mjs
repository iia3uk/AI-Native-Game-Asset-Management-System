import { unityCollection, unityField, unityVector } from '../../../../materials/unity/yaml.mjs'
import { requirePrefab } from '../documents.mjs'
import { instanceOverride } from './instance.mjs'

const colliderTypes = new Set(['64', '65', '135', '136'])
const bit = /^[01]$/
const integer = /^\d{1,10}$/
const scalar = value => unityVector('{x: ' + value + '}', ['x'])?.[0]

export function replaceField(body, field, value, issue) {
  const line = new RegExp('^  ' + field + ':[^\\r\\n]*', 'gm')
  requirePrefab([...body.matchAll(line)].length === 1, issue)
  return body.replace(line, () => '  ' + field + ': ' + value)
}

export function replaceList(body, field, map, issue) {
  const text = unityCollection(body, field)
  const header = new RegExp('^  ' + field + ':[ \\t]*\\r?\\n', 'm').exec(body)
  requirePrefab(header && text, issue)
  const start = header.index + header[0].length
  const lines = text.trimEnd().split(/\r?\n/)
  return body.slice(0, start) + lines.map(map).join('\n') + '\n' + body.slice(start + text.length)
}

function numericVector(body, field, axis, value, keys) {
  const data = unityVector(unityField(body, field) ?? '', keys)
  const index = keys.indexOf(axis)
  const component = scalar(value)
  requirePrefab(data && index !== -1 && Number.isFinite(component), instanceOverride)
  data[index] = component
  return replaceField(body, field, '{' + keys.map((key, i) => key + ': ' + data[i]).join(', ') + '}', instanceOverride)
}

export function applyPrefabOverride(row, { property, value, object }) {
  const { type, body } = row
  if (object === '{fileID: 0}') {
    const [field, axis, extra] = property.split('.')
    const position = type === '4' && ['m_LocalPosition', 'm_LocalScale', 'm_LocalRotation'].includes(field)
    const shape = (type === '65' && field === 'm_Size') || (colliderTypes.has(type) && field === 'm_Center')
    if ((position || shape) && axis && !extra) {
      return numericVector(body, field, axis, value, field === 'm_LocalRotation' ? ['x', 'y', 'z', 'w'] : ['x', 'y', 'z'])
    }
    if (type === '4' && ((field === 'm_LocalEulerAnglesHint' && /^[xyz]$/.test(axis ?? '') && !extra &&
        Number.isFinite(scalar(value))) || (property === 'm_RootOrder' && integer.test(value)))) return body
    if ((type === '1' && property === 'm_Name' && value.trim() && !/[\x00-\x1f]/.test(value)) ||
        (type === '1' && property === 'm_IsActive' && bit.test(value)) ||
        (type === '1' && property === 'm_Layer' && integer.test(value) && Number(value) <= 31) ||
        (property === 'm_Enabled' && (['23', '111', '137'].includes(type) || colliderTypes.has(type)) && bit.test(value)) ||
        (property === 'm_IsTrigger' && colliderTypes.has(type) && bit.test(value)) ||
        (property === 'm_Convex' && type === '64' && bit.test(value)) ||
        (property === 'm_CookingOptions' && type === '64' && integer.test(value)) ||
        (property === 'm_Direction' && type === '136' && /^[012]$/.test(value)) ||
        (['135', '136'].includes(type) && property === 'm_Radius' && scalar(value) > 0) ||
        (type === '136' && property === 'm_Height' && scalar(value) > 0)) {
      return replaceField(body, property, value, instanceOverride)
    }
  }
  const slot = ['23', '137'].includes(type) && /^m_Materials\.Array\.data\[(\d{1,3})\]$/.exec(property)
  if (value === '' && slot) {
    let replaced = false
    const updated = replaceList(body, 'm_Materials', (line, index) => {
      if (index !== Number(slot[1])) return line
      requirePrefab(/^  - \{fileID: /.test(line), instanceOverride)
      replaced = true
      return '  - ' + object
    }, instanceOverride)
    requirePrefab(replaced, instanceOverride)
    return updated
  }
  if (value === '' && ['33', '64', '137'].includes(type) && property === 'm_Mesh') {
    return replaceField(body, property, object, instanceOverride)
  }
  requirePrefab(false, instanceOverride)
}
