import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readTextMesh } from '../core/conversion/unity/text-prefab/mesh.mjs'
import { prefabSkinNodes } from '../core/conversion/unity/text-prefab/skin/renderer.mjs'

function source(raw) {
  const inverse = [1, 0, 0, 2, 0, 1, 0, -1, 0, 0, 1, 0.25, 0, 0, 0, 1]
  const matrices = [inverse, inverse].flatMap(matrix => matrix.map((value, i) =>
    (i ? '    ' : '  - ') + 'e' + Math.floor(i / 4) + (i % 4) + ': ' + value))
  const channels = Array.from({ length: 14 }, (_, i) => {
    const [stream, offset, format, dimension] = { 0: [0, 0, 0, 3], 12: [1, 0, 0, 4], 13: [1, 16, 10, 4] }[i] ?? [0, 0, 0, 0]
    return ['    - stream: ' + stream, '      offset: ' + offset, '      format: ' + format, '      dimension: ' + dimension]
  }).flat()
  return [
    '%YAML 1.1', '%TAG !u! tag:unity3d.com,2011:', '--- !u!43 &4300000', 'Mesh:', '  m_Name: Rig',
    '  serializedVersion: 12', '  m_SubMeshes:', '  - serializedVersion: 2', '    firstByte: 0',
    '    indexCount: 3', '    topology: 0', '    baseVertex: 0', '    firstVertex: 0', '    vertexCount: 3',
    '  m_BindPose:', ...matrices, '  m_MeshCompression: 0', '  m_IndexFormat: 0', '  m_IndexBuffer: 000001000200',
    '  m_VertexData:', '    serializedVersion: 3', '    m_VertexCount: 3', '    m_Channels:', ...channels,
    '    m_DataSize: ' + raw.length, '    _typelessdata: ' + raw.toString('hex'), '',
  ].join('\n')
}

test('Unity text skin keeps matrix axes and bone order across aligned vertex streams', () => {
  const raw = Buffer.alloc(48 + 3 * 32)
  raw.writeFloatLE(1, 12)
  raw.writeFloatLE(1, 28)
  for (let i = 0; i < 3; i++) {
    const at = 48 + i * 32
    raw.writeFloatLE(0.75, at)
    raw.writeFloatLE(0.25, at + 4)
    raw.writeUInt32LE(1, at + 16)
  }
  const decode = () => readTextMesh(source(raw), '4300000', AbortSignal.timeout(5000), { skinned: true })
  const { inverseBindMatrices, channels } = decode()
  assert.equal(inverseBindMatrices.count, 2)
  assert.deepEqual([48, 52, 56].map(offset => inverseBindMatrices.buffer.readFloatLE(offset)), [-2, -1, 0.25])
  assert.equal(channels.get('POSITION').buffer.readFloatLE(12), -1)
  assert.deepEqual([0, 2].map(offset => channels.get('JOINTS_0').buffer.readUInt16LE(offset)), [1, 0])
  assert.deepEqual([0, 4].map(offset => channels.get('WEIGHTS_0').buffer.readFloatLE(offset)), [0.75, 0.25])
  raw.writeUInt32LE(2, 64)
  assert.throws(decode, { message: 'unity-prefab-skin-reference' })
  raw.writeUInt32LE(1, 64)
  raw.writeFloatLE(5, 48)
  assert.throws(decode, { message: 'unity-prefab-skin-layout' })

  const chain = [{ name: 'Base', parentIndex: null }, { name: 'Bone', parentIndex: 0 }, { name: 'Other', parentIndex: null }]
  const ids = new Map([['11', 0], ['22', 1], ['33', 2]])
  assert.deepEqual(prefabSkinNodes(chain, ids, { root: '11', joints: ['22', '11'] }, 2), { skeleton: 0, joints: [1, 0] })
  assert.throws(() => prefabSkinNodes(chain, ids, { root: '11', joints: ['11', '33'] }, 2),
    { message: 'unity-prefab-skin-reference' })
})
