import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { readModel } from '../core/engines/defold/gltf.mjs'
import { testDirectory } from './server-fixture.mjs'

test('Defold repairs rounded glTF position bounds without duplicating or changing geometry', async t => {
  const root = await testDirectory(t)
  const actualMinimum = Math.fround(-2.708970546722412)
  const coordinates = [actualMinimum, 0, 0, 1, 0, 0, 0, 1, 0]
  const geometry = Buffer.alloc(coordinates.length * 4)
  coordinates.forEach((value, index) => geometry.writeFloatLE(value, index * 4))
  const document = {
    asset: { version: '2.0' }, buffers: [{ byteLength: geometry.length, uri: 'triangle.bin' }],
    bufferViews: [{ buffer: 0, byteLength: geometry.length }],
    accessors: [{ bufferView: 0, type: 'VEC3', count: 3, componentType: 5126, min: [-2.70897, 0, 0], max: [1, 1, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  }
  const original = JSON.stringify(document)
  await writeFile(join(root, 'triangle.gltf'), original)
  await writeFile(join(root, 'triangle.bin'), geometry)
  const files = new Map()
  const result = await readModel(root, {
    source: { ext: 'gltf' }, entry: 'triangle.gltf', files: ['triangle.gltf', 'triangle.bin'],
  }, {
    usePbr: true, preparedScene: 'object/prepared/triangle.gltf', emit: (path, data) => files.set(path, data),
    signal: AbortSignal.timeout(5000),
  })
  assert.equal(result.prepared.positionBounds, 1)
  const prepared = JSON.parse(files.get('prepared/triangle.gltf'))
  assert.deepEqual(prepared.accessors[0].min, [actualMinimum, 0, 0])
  assert.deepEqual(prepared.accessors[0].max, [1, 1, 0])
  assert.equal(prepared.buffers[0].uri, '../../triangle.bin')
  assert.equal(files.has('prepared/model-data.bin'), false)
  assert.deepEqual(await readFile(join(root, 'triangle.bin')), geometry)
  assert.equal(await readFile(join(root, 'triangle.gltf'), 'utf8'), original)
})

test('Defold replaces zero normals using the indexed triangle while preserving valid normals', async t => {
  const root = await testDirectory(t)
  const original = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1]
  const geometry = Buffer.alloc(original.length * 4 + 6)
  original.forEach((value, index) => geometry.writeFloatLE(value, index * 4))
  for (let index = 0; index < 3; index++) geometry.writeUInt16LE(index, original.length * 4 + index * 2)
  const document = {
    asset: { version: '2.0' }, buffers: [{ byteLength: geometry.length, uri: 'triangle.bin' }],
    bufferViews: [
      { buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 36 },
      { buffer: 0, byteOffset: 72, byteLength: 6 },
    ],
    accessors: [
      { bufferView: 0, type: 'VEC3', count: 3, componentType: 5126, min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 1, type: 'VEC3', count: 3, componentType: 5126 },
      { bufferView: 2, type: 'SCALAR', count: 3, componentType: 5123 },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2 }] }],
  }
  await writeFile(join(root, 'triangle.gltf'), JSON.stringify(document))
  await writeFile(join(root, 'triangle.bin'), geometry)
  const files = new Map()
  const result = await readModel(root, {
    source: { ext: 'gltf' }, entry: 'triangle.gltf', files: ['triangle.gltf', 'triangle.bin'],
  }, {
    usePbr: true, preparedScene: 'object/prepared/triangle.gltf', emit: (path, data) => files.set(path, data),
    signal: AbortSignal.timeout(5000),
  })
  assert.equal(result.prepared.normalAccessors, 1)
  assert.equal(result.prepared.positionBounds, undefined)
  const prepared = JSON.parse(files.get('prepared/triangle.gltf'))
  assert.equal(prepared.meshes[0].primitives[0].attributes.NORMAL, 3)
  const normals = files.get('prepared/model-data.bin')
  assert.deepEqual(Array.from({ length: 9 }, (_, index) => normals.readFloatLE(index * 4)), [0, 0, 1, 0, 0, 1, 0, 0, 1])
  assert.deepEqual(await readFile(join(root, 'triangle.bin')), geometry)
})
