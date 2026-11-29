import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { readModel } from '../core/engines/defold/gltf.mjs'
import { testDirectory } from './server-fixture.mjs'

test('Defold repairs invalid tangents from UVs and retains valid vectors and original buffers', async t => {
  const root = await testDirectory(t)
  const groups = [
    [0, 0, 0, 1, 0, 0, 0, 1, 0],
    [0, 0, 1, 0, 0, 1, 0, 0, 1],
    [0, 0, 1, 0, 0, 1],
    [0, 0, 0, 0, 0, 1, 0, -1, 0, 0, 0, 1],
  ]
  const bytes = Buffer.alloc(groups.flat().length * 4)
  groups.flat().forEach((value, i) => bytes.writeFloatLE(value, i * 4))
  let offset = 0
  const views = groups.map(group => {
    const byteLength = group.length * 4
    const view = { buffer: 0, byteOffset: offset, byteLength }
    offset += byteLength
    return view
  })
  const primitive = { attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, TANGENT: 3 } }
  const document = {
    asset: { version: '2.0' }, buffers: [{ byteLength: bytes.length, uri: 'triangle.bin' }], bufferViews: views,
    accessors: ['VEC3', 'VEC3', 'VEC2', 'VEC4'].map((type, bufferView) =>
      ({ bufferView, type, count: 3, componentType: 5126 })),
    meshes: [{ primitives: [primitive] }],
  }
  const original = JSON.stringify(document)
  await writeFile(join(root, 'triangle.gltf'), original)
  await writeFile(join(root, 'triangle.bin'), bytes)
  const files = new Map()
  const entry = { source: { ext: 'gltf' }, entry: 'triangle.gltf', files: ['triangle.gltf', 'triangle.bin'] }
  const report = await readModel(root, entry, {
    usePbr: true, preparedScene: 'object/prepared/triangle.gltf',
    emit: (path, data) => files.set(path, data), signal: AbortSignal.timeout(5000),
  })
  assert.deepEqual(report.prepared.tangentVectors, { primitives: 1, vertices: 2 })
  const scene = JSON.parse(files.get('prepared/triangle.gltf'))
  assert.equal(scene.buffers[0].uri, '../../triangle.bin')
  assert.equal(scene.meshes[0].primitives[0].attributes.TANGENT, 4)
  const repaired = files.get('prepared/model-data.bin')
  assert.deepEqual(Array.from({ length: 12 }, (_, i) => repaired.readFloatLE(i * 4)),
    [1, 0, 0, 1, 0, 1, 0, -1, 1, 0, 0, 1])
  assert.equal(await readFile(join(root, 'triangle.gltf'), 'utf8'), original)
  assert.deepEqual(await readFile(join(root, 'triangle.bin')), bytes)
})
