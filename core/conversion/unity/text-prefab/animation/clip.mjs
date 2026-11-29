import { unityCollection, unityField, unityVector, unquote } from '../../../../materials/unity/yaml.mjs'
import { localId, objectDocuments, requirePrefab } from '../documents.mjs'
import { animationLayout } from './component.mjs'

const paths = [['m_PositionCurves', 'translation', ['x', 'y', 'z'], [-1, 1, 1]],
  ['m_RotationCurves', 'rotation', ['x', 'y', 'z', 'w'], [1, -1, -1, 1]],
  ['m_ScaleCurves', 'scale', ['x', 'y', 'z'], [1, 1, 1]]]
const numeric = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i
const maxKeys = 2048

function vector(line, name, axes, sign) {
  const prefix = '        ' + name + ': '
  const values = line?.startsWith(prefix) && unityVector(line.slice(prefix.length), axes)
  requirePrefab(values && values.every(value => Math.abs(value) <= 1e8), animationLayout)
  return values.map((value, i) => value * sign[i])
}

function keyframe(text, axes, sign) {
  const lines = text.trimEnd().split('\n')
  const value = /^        time: (.*)$/.exec(lines[0])?.[1]
  const time = Math.fround(Number(value))
  requirePrefab(lines.length === 8 && numeric.test(value ?? '') && time >= 0 && time <= 600 &&
    /^        tangentMode: \d+$/.test(lines[4]) && lines[5] === '        weightedMode: 0' &&
    lines[6].startsWith('        inWeight: ') && lines[7].startsWith('        outWeight: '), animationLayout)
  const pose = vector(lines[1], 'value', axes, sign)
  if (axes.length === 4) {
    const norm = Math.hypot(...pose)
    requirePrefab(Math.abs(norm - 1) <= 0.001, animationLayout)
    pose.forEach((value, i) => { pose[i] = value / norm })
  }
  return { time, cubic: [
    ...vector(lines[2], 'inSlope', axes, sign), ...pose, ...vector(lines[3], 'outSlope', axes, sign),
  ] }
}

function readTracks(body, field, path, axes, sign) {
  if (unityField(body, field) === '[]') return []
  const section = unityCollection(body, field).replace(/\r\n/g, '\n')
  const records = section.split(/^  - curve:\n/gm)
  requirePrefab(records[0] === '' && records.length > 1 && records.length <= 257, animationLayout)
  return records.slice(1).map(record => {
    const match = /^      serializedVersion: 2\n      m_Curve:\n([\s\S]+?)^      m_PreInfinity: 2\n      m_PostInfinity: 2\n      m_RotationOrder: [0-5]\n    path:[ \t]*(.*)[ \t]*\n?$/m.exec(record)
    requirePrefab(match && match[0].trimEnd() === record.trimEnd(), animationLayout)
    const keys = match[1].split(/^      - serializedVersion: 3\n/gm)
    requirePrefab(keys[0] === '' && keys.length >= 2 && keys.length <= maxKeys + 1, animationLayout)
    const nodePath = unquote(match[2])
    requirePrefab(nodePath.length <= 1024 && !/[\x00-\x1f]/.test(nodePath), animationLayout)
    const times = []
    const values = []
    for (const text of keys.slice(1)) {
      const { time, cubic } = keyframe(text, axes, sign)
      requirePrefab(!times.length || times.at(-1) < time, animationLayout)
      times.push(time)
      values.push(...cubic)
    }
    return { path, nodePath, times, values, dimension: axes.length }
  })
}

export function readTextClip(text, id) {
  const asset = objectDocuments(text).get(id)
  const body = asset?.body ?? ''
  const name = unquote(unityField(body, 'm_Name') ?? '')
  const settings = unityCollection(body, 'm_AnimationClipSettings')
  const end = /^    m_StopTime: (.+)\r?$/m.exec(settings)?.[1]?.trim()
  requirePrefab(asset?.type === '74' && body.startsWith('AnimationClip:') && name.length > 0 && name.length <= 180 &&
    !/[\x00-\x1f]/.test(name) && unityField(body, 'serializedVersion') === '7' && unityField(body, 'm_Legacy') === '1' &&
    unityField(body, 'm_Compressed') === '0' && ['m_CompressedRotationCurves', 'm_EulerCurves', 'm_FloatCurves',
      'm_PPtrCurves', 'm_Events'].every(field => unityField(body, field) === '[]') &&
    ['m_CorrespondingSourceObject', 'm_PrefabInstance', 'm_PrefabAsset']
      .every(field => localId(unityField(body, field)) === '0') &&
    /^    m_StartTime: 0\r?$/m.test(settings) && /^    m_HasAdditiveReferencePose: 0\r?$/m.test(settings) &&
    /^    m_Mirror: 0\r?$/m.test(settings) && numeric.test(end ?? ''), animationLayout)
  const tracks = paths.flatMap(spec => readTracks(body, ...spec))
  requirePrefab(tracks.length > 0 && tracks.length <= 256 &&
    Math.abs(Math.max(...tracks.map(track => track.times.at(-1))) - Number(end)) < 0.0001, animationLayout)
  return { name, tracks }
}
