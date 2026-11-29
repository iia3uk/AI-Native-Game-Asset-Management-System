import { checker } from '../../examples/defold-demo/media.mjs'
import { unityEntries } from './unitypackage.mjs'

const header = '%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n'
const links = '  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n'
const doc = (type, id, name, fields) => '--- !u!' + type + ' &' + id + '\n' + name + ':\n' + links + fields
const ids = { mesh: '1'.repeat(32), prefab: '2'.repeat(32), unsupported: '3'.repeat(32),
  material: '4'.repeat(32), texture: '5'.repeat(32), invalid: '6'.repeat(32), collider: '7'.repeat(32),
  brokenPaint: '8'.repeat(32), missingSurface: '9'.repeat(32), missingImagePrefab: 'a'.repeat(32) }

const triangle = [
  [0, 0, 0, 0, 0, 1, 0, 0],
  [1, 0, 0, 0, 0, 1, 1, 0],
  [0, 1, 0, 0, 0, 1, 0, 1],
]

function mesh(vertices, indices) {
  const data = Buffer.alloc(vertices.length * 32)
  const indexBuffer = Buffer.alloc(indices.length * 2)
  indices.forEach((value, index) => indexBuffer.writeUInt16LE(value, index * 2))
  for (const [index, fields] of vertices.entries()) {
    fields.forEach((value, field) => data.writeFloatLE(value, index * 32 + field * 4))
  }
  const channels = Array.from({ length: 14 }, (_, i) => {
    const [offset, dimension] = { 0: [0, 3], 1: [12, 3], 4: [24, 2] }[i] ?? [0, 0]
    return '    - stream: 0\n      offset: ' + offset + '\n      format: 0\n      dimension: ' + dimension + '\n'
  }).join('')
  return header + doc(43, 4300000, 'Mesh', '  m_Name: Mesh\n  serializedVersion: 12\n' +
    '  m_SubMeshes:\n  - serializedVersion: 2\n    firstByte: 0\n    indexCount: ' + indices.length + '\n    topology: 0\n' +
    '    baseVertex: 0\n    firstVertex: 0\n    vertexCount: ' + vertices.length + '\n' +
    '  m_BindPose: []\n  m_MeshCompression: 0\n  m_IndexFormat: 0\n  m_IndexBuffer: ' + indexBuffer.toString('hex') +
    '\n  m_VertexData:\n    serializedVersion: 3\n    m_VertexCount: ' + vertices.length + '\n    m_Channels:\n' + channels +
    '    m_DataSize: ' + data.length + '\n    _typelessdata: ' + data.toString('hex') + '\n  m_StreamData:\n    size: 0\n    path:\n')
}

function prefab(meshId, material = ids.material) {
  const gameObject = (id, name, components) => doc(1, id, 'GameObject',
    '  m_Component:\n' + components.map(value => '  - component: {fileID: ' + value + '}\n').join('') +
    '  m_Name: ' + name + '\n  m_Layer: 0\n  m_IsActive: 1\n')
  const transform = (id, owner, parent, children, position) => doc(4, id, 'Transform',
    '  m_GameObject: {fileID: ' + owner + '}\n  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}\n' +
    '  m_LocalPosition: ' + position + '\n  m_LocalScale: {x: 1, y: 1, z: 1}\n' +
    '  m_Children:' + (children.length ? '\n' + children.map(value => '  - {fileID: ' + value + '}\n').join('') : ' []\n') +
    '  m_Father: {fileID: ' + parent + '}\n')
  return header + gameObject(1, 'Root', [2]) + transform(2, 1, 0, [11], '{x: 0, y: 0, z: 0}') +
    gameObject(10, 'Static panel', [11, 12, 13, 14, 15, 16]) + transform(11, 10, 2, [], '{x: 2, y: 1, z: -3}') +
    doc(33, 12, 'MeshFilter', '  m_GameObject: {fileID: 10}\n  m_Mesh: {fileID: ' + meshId + ', guid: ' + ids.mesh + ', type: 2}\n') +
    doc(23, 13, 'MeshRenderer', '  m_GameObject: {fileID: 10}\n  m_Enabled: 1\n  m_Materials:\n' +
      '  - {fileID: 2100000, guid: ' + material + ', type: 2}\n') +
    doc(65, 14, 'BoxCollider', '  m_GameObject: {fileID: 10}\n  m_Material: {fileID: 0}\n' +
      '  m_Enabled: 1\n  m_IsTrigger: 0\n  m_Size: {x: 2, y: 2, z: 1}\n  m_Center: {x: 1, y: 0, z: 0}\n') +
    doc(64, 15, 'MeshCollider', '  m_GameObject: {fileID: 10}\n  m_Material: {fileID: 0}\n' +
      '  m_Enabled: 1\n  m_IsTrigger: 0\n  m_Convex: 0\n  m_CookingOptions: 30\n' +
      '  m_Mesh: {fileID: 4300001, guid: ' + ids.mesh + ', type: 2}\n') +
    doc(64, 16, 'MeshCollider', '  m_GameObject: {fileID: 10}\n  m_Material: {fileID: 0}\n' +
      '  m_Enabled: 1\n  m_IsTrigger: 0\n  m_Convex: 1\n  m_CookingOptions: 30\n' +
      '  m_Mesh: {fileID: 4300000, guid: ' + ids.collider + ', type: 2}\n')
}

function paint(missingMap = false) {
  const map = (property, id) => '    - ' + property + ':\n' +
    '        m_Texture: {fileID: 2800000, guid: ' + id + ', type: 3}\n' +
    '        m_Scale: {x: 1, y: 1}\n        m_Offset: {x: 0, y: 0}\n'
  return header + doc(21, 2100000, 'Material', '  m_Name: Paint\n' +
    '  m_Shader: {fileID: 46, guid: 0000000000000000f000000000000000, type: 0}\n' +
    (missingMap ? '  m_ShaderKeywords: _METALLICGLOSSMAP\n' : '') +
    '  m_SavedProperties:\n    m_TexEnvs:\n' + map('_MainTex', ids.texture) +
    (missingMap ? map('_MetallicGlossMap', ids.missingSurface) : '') +
    '    m_Floats:\n    - _Metallic: 0.25\n    - _Glossiness: 0.75\n')
}

export function unityTextPrefabEntries() {
  const staticPrefab = prefab(4300000)
  return [
    ...unityEntries(ids.mesh, 'Assets/Mesh.asset', mesh(triangle, [0, 1, 2])),
    ...unityEntries(ids.collider, 'Assets/Collider.asset',
      mesh([...triangle, [0, 0, 2, 0, 0, 1, 1, 1]], [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3])),
    ...unityEntries(ids.prefab, 'Assets/Solid.prefab', staticPrefab),
    ...unityEntries(ids.unsupported, 'Assets/Rigged.prefab', staticPrefab + doc(137, 18, 'SkinnedMeshRenderer', '')),
    ...unityEntries(ids.invalid, 'Assets/Missing.prefab', prefab(4300001)),
    ...unityEntries(ids.missingImagePrefab, 'Assets/MissingImage.prefab', prefab(4300000, ids.brokenPaint)),
    ...unityEntries(ids.material, 'Assets/Paint.mat', paint()),
    ...unityEntries(ids.brokenPaint, 'Assets/BrokenPaint.mat', paint(true)),
    ...unityEntries(ids.texture, 'Assets/Paint.png', checker()),
  ]
}
