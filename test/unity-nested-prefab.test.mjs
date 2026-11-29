import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { readPrefabHierarchy } from '../core/conversion/unity/text-prefab/hierarchy.mjs'
import { expandPrefab } from '../core/conversion/unity/text-prefab/instances/expand.mjs'
import { unityTextPrefabEntries } from './fixtures/unity-text-prefab.mjs'
import { testDirectory } from './server-fixture.mjs'

const parentId = 'a'.repeat(32)
const childId = '2'.repeat(32)
const missingId = 'c'.repeat(32)
const header = '%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n'
const reference = (id, guid) => '{fileID: ' + id + ', guid: ' + guid + ', type: 3}'
const plain = unityTextPrefabEntries().find(row => row.name === childId + '/asset').payload
const preamble = plain.slice(0, plain.indexOf('--- !u!1 &10')).replace('  - {fileID: 11}\n',
  '  - {fileID: 20001}\n  - {fileID: 20002}\n')

function instance(id, alias, x, guid, { property = 'm_LocalPosition.x', strippedID = '2', targetGuid = guid,
  removed = '' } = {}) {
  return [
    '--- !u!1001 &' + id, 'PrefabInstance:', '  m_ObjectHideFlags: 0', '  serializedVersion: 2',
    '  m_Modification:', '    serializedVersion: 3', '    m_TransformParent: {fileID: 2}', '    m_Modifications:',
    '    - target: ' + reference(2, targetGuid), '      propertyPath: ' + property, '      value: ' + x,
    '      objectReference: {fileID: 0}',
    '    m_RemovedComponents: []', '    m_RemovedGameObjects:' + (removed || ' []'),
    '    m_AddedGameObjects: []', '    m_AddedComponents: []',
    '  m_SourcePrefab: ' + reference(100100000, guid),
    '--- !u!4 &' + alias + ' stripped', 'Transform:',
    '  m_CorrespondingSourceObject: ' + reference(strippedID, guid),
    '  m_PrefabInstance: {fileID: ' + id + '}', '  m_PrefabAsset: {fileID: 0}', '',
  ].join('\n')
}

test('nested Prefab instances isolate overrides and reject unverified or unsupported edits', async t => {
  const root = await testDirectory(t)
  await mkdir(join(root, 'Source'))
  const stage = async (id, body) => {
    const name = id + '.prefab'
    const output = 'Source/' + name
    await writeFile(join(root, output), body)
    return { id, output, sourcePath: 'Assets/' + name, size: Buffer.byteLength(body),
      hash: createHash('sha256').update(body).digest('hex') }
  }
  assert.ok(plain.startsWith(header))
  const child = await stage(childId, plain)
  const local = new Map([[child.id, child]])
  const nested = (guid, options) => preamble + instance(51, 20001, 3, guid, options) + instance(52, 20002, -6, childId)
  const decode = async body => {
    const parent = await stage(parentId, body)
    return readPrefabHierarchy(await expandPrefab(root, parent, new Map([...local, [parent.id, parent]]),
      AbortSignal.timeout(5000)))
  }
  const nodes = await decode(nested(childId))
  assert.deepEqual(nodes.map(node => [node.name, node.parentIndex, node.translation[0]]),
    [['Root', null, 0], ['Root', 0, 3], ['Static panel', 1, 2], ['Root', 0, -6], ['Static panel', 3, 2]])
  assert.deepEqual(nodes[2].render, nodes[4].render)
  assert.deepEqual(nodes.map(node => node.colliders.length), [0, 0, 3, 0, 3])
  assert.equal(await readFile(join(root, child.output), 'utf8'), plain)
  for (const body of [
    nested(missingId), nested(parentId), nested(childId, { targetGuid: missingId }),
    nested(childId, { strippedID: '13' }),
  ]) await assert.rejects(decode(body), { message: 'unity-prefab-instance-reference' })
  for (const body of [
    nested(childId, { property: 'm_LocalPosition.xx' }),
    nested(childId, { removed: '\n    - ' + reference(10, childId) }),
  ]) await assert.rejects(decode(body), { message: 'unity-prefab-instance-override' })
  await writeFile(join(root, child.output), plain.replace('Static panel', 'Tamper panel'))
  await assert.rejects(decode(nested(childId)), /Staged Unity text changed/)
})
