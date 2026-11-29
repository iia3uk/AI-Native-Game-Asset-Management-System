import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { bundleGlbParts } from '../core/conversion/unity/bundle-glb-parts.mjs'
import { readModel } from '../core/engines/defold/gltf.mjs'
import { checker, model } from '../examples/defold-demo/media.mjs'
import { testDirectory } from './server-fixture.mjs'

test('Defold reduces extra skin weight sets without changing the model buffers or animation', async t => {
  for (const ext of ['glb', 'gltf']) {
    await t.test(ext, async t => {
      const root = await testDirectory(t)
      const source = 'input/Mascot.' + ext
      const files = [source, 'input/Panel.bin', 'input/Checker.png']
      const generated = 'objects/test/prepared/Mascot.gltf'
      const fixture = model(true, { external: ext === 'gltf', extendedSkin: true })
      const original = Buffer.isBuffer(fixture) ? bundleGlbParts(fixture).document : fixture.document
      const originalBytes = Buffer.isBuffer(fixture) ? fixture : Buffer.from(JSON.stringify(original))
      await mkdir(join(root, 'input'))
      await writeFile(join(root, source), originalBytes)
      if (ext === 'gltf') {
        await writeFile(join(root, files[1]), fixture.binary)
        await writeFile(join(root, files[2]), checker())
      }
      const outputs = new Map()
      const entry = { source: { ext }, entry: source, files }
      const options = { usePbr: true, preparedScene: generated, signal: AbortSignal.timeout(5000),
        emit: (path, data) => outputs.set(path, data), writeTexture: (ext, bytes) => bytes.toString('hex') }
      const report = await readModel(root, entry, options)
      const output = JSON.parse(outputs.get('prepared/Mascot.gltf'))
      const weights = outputs.get('prepared/model-data.bin')
      assert.deepEqual(await readFile(join(root, source)), originalBytes)
      assert.deepEqual(output.animations, original.animations)
      assert.deepEqual(output.nodes, original.nodes)
      assert.deepEqual(output.skins, original.skins)
      const { attributes } = output.meshes[0].primitives[0]
      assert.equal(attributes.JOINTS_1, undefined)
      assert.equal(attributes.WEIGHTS_1, undefined)
      for (const key of ['POSITION', 'TEXCOORD_0', 'NORMAL', 'TANGENT']) {
        assert.equal(attributes[key], original.meshes[0].primitives[0].attributes[key])
      }
      const outputView = key => output.bufferViews[output.accessors[attributes[key]].bufferView]
      assert.equal(output.buffers[0].uri, '../../../input/' + (ext === 'glb' ? 'Mascot.glb' : 'Panel.bin'))
      assert.equal(output.buffers.at(-1).uri, 'model-data.bin')
      const count = output.accessors[attributes.POSITION].count
      assert.equal(weights.length, count * 24)
      assert.equal(report.prepared.skinWeights.vertices, count)
      assert.equal(report.prepared.skinWeights.trimmedVertices, count)
      assert.ok(Math.abs(report.prepared.skinWeights.maxDiscardedWeight - 2 / 255) < 1e-6)
      assert.ok(report.limitations.includes('skin-influences-reduced'))
      assert.equal(report.materials[0].bindings.length, 5)
      const oldView = original.bufferViews[original.accessors[attributes.POSITION].bufferView]
      const position = outputView('POSITION')
      const offset = ext === 'glb' ? 28 + fixture.readUInt32LE(12) : 0
      assert.equal(position.byteOffset ?? 0, (oldView.byteOffset ?? 0) + offset)
      assert.deepEqual([0, 1, 2, 3].map(i => weights.readUInt16LE(outputView('JOINTS_0').byteOffset + i * 2)),
        [0, 2, 3, 4])
      for (const [i, weight] of [224, 14, 11, 4].entries()) {
        assert.ok(Math.abs(weights.readFloatLE(outputView('WEIGHTS_0').byteOffset + i * 4) - weight / 253) < 1e-6)
      }

      if (ext === 'gltf') {
        // A malformed stream may point beyond its verified buffer view.
        const originalAttributes = original.meshes[0].primitives[0].attributes
        original.accessors[originalAttributes.WEIGHTS_1].byteOffset = fixture.binary.length
        await writeFile(join(root, source), JSON.stringify(original))
        outputs.clear()
        await assert.rejects(readModel(root, entry, options), { code: 'defold-skin-layout' })
        assert.equal(outputs.size, 0)
        original.buffers[0].uri = '../../outside.bin'
        await writeFile(join(root, source), JSON.stringify(original))
        await assert.rejects(readModel(root, entry, options), /outside the verified export/)
      }
    })
  }
})
