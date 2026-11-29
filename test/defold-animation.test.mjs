import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { readModel } from '../core/engines/defold/gltf.mjs'
import { testDirectory } from './server-fixture.mjs'

test('Defold samples cubic transforms while retaining original data and other samplers', async t => {
  const root = await testDirectory(t)
  const values = [0, 1, ...[0, 0, 0], ...[0, 1, 0], ...[2, 0, 0], ...[0, 0, 0], ...[1, 2, 0], ...[0, 0, 0]]
  const bytes = Buffer.alloc(values.length * 4)
  values.forEach((value, index) => bytes.writeFloatLE(value, index * 4))
  const linear = { input: 0, output: 2, interpolation: 'LINEAR' }
  const document = {
    asset: { version: '2.0' }, nodes: [{}], buffers: [{ byteLength: bytes.length, uri: 'motion.bin' }],
    bufferViews: [{ buffer: 0, byteLength: 8 }, { buffer: 0, byteOffset: 8, byteLength: 72 }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 2, type: 'SCALAR' },
      { bufferView: 1, componentType: 5126, count: 6, type: 'VEC3' },
      { bufferView: 1, componentType: 5126, count: 2, type: 'VEC3' },
    ],
    animations: [{ name: 'Move', samplers: [{ input: 0, output: 1, interpolation: 'CUBICSPLINE' }, linear],
      channels: [{ sampler: 0, target: { node: 0, path: 'translation' } },
        { sampler: 1, target: { node: 0, path: 'scale' } }] }],
  }
  const original = JSON.stringify(document)
  await writeFile(join(root, 'motion.gltf'), original)
  await writeFile(join(root, 'motion.bin'), bytes)
  const files = new Map()
  const entry = { source: { ext: 'gltf' }, entry: 'motion.gltf', files: ['motion.gltf', 'motion.bin'] }
  const options = { usePbr: true, preparedScene: 'object/prepared/motion.gltf', emit: (path, data) => files.set(path, data),
    signal: AbortSignal.timeout(5000) }
  const report = await readModel(root, entry, options)
  const output = JSON.parse(files.get('prepared/motion.gltf'))
  const extra = files.get('prepared/model-data.bin')
  const [motion, unchanged] = output.animations[0].samplers
  assert.equal(report.prepared.animationSamples.tracks, 1)
  assert.equal(motion.interpolation, 'LINEAR')
  assert.deepEqual(unchanged, linear)
  assert.deepEqual(output.animations[0].channels, document.animations[0].channels)
  assert.equal(output.buffers[0].uri, '../../motion.bin')
  assert.equal(await readFile(join(root, 'motion.gltf'), 'utf8'), original)
  assert.deepEqual(await readFile(join(root, 'motion.bin')), bytes)
  const access = id => output.bufferViews[output.accessors[id].bufferView].byteOffset
  const count = output.accessors[motion.input].count
  assert.equal(count, report.prepared.animationSamples.keys)
  const times = Array.from({ length: count }, (_, i) => extra.readFloatLE(access(motion.input) + i * 4))
  const center = times.indexOf(0.5)
  assert.ok(center >= 0)
  assert.equal(times[0], 0)
  assert.equal(times.at(-1), 1)
  const at = access(motion.output) + center * 12
  assert.deepEqual([extra.readFloatLE(at), extra.readFloatLE(at + 4), extra.readFloatLE(at + 8)], [0.75, 1.5, 0])

  document.accessors[1].count = 5
  await writeFile(join(root, 'motion.gltf'), JSON.stringify(document))
  files.clear()
  await assert.rejects(readModel(root, entry, options), { code: 'defold-animation-layout' })
  assert.equal(files.size, 0)
})
