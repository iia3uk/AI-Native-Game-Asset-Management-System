import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { bundleGlbParts } from '../core/conversion/unity/bundle-glb-parts.mjs'
import { restorePrefabMaterials } from '../core/conversion/unity/materials/prefab.mjs'
import { fileInfo } from '../core/files/asset-files.mjs'
import { model } from '../examples/defold-demo/media.mjs'
import { testDirectory } from './server-fixture.mjs'

test('Prefab material restoration retains a converted map when its authored source is missing', async t => {
  const root = await testDirectory(t)
  const relative = 'converted.glb'
  const bytes = model(false)
  await writeFile(join(root, relative), bytes)
  const original = bundleGlbParts(bytes)
  const name = original.document.materials[0].name
  const guid = '1'.repeat(32)
  const fileID = '2100000'
  const material = { fileID, shader: { guid: '0000000000000000f000000000000000', fileID: '46' },
    textures: [{ property: '_MainTex', reference: { guid: '3'.repeat(32), fileID: '2800000' } }],
    numbers: {}, colors: { _Color: [0.5, 0.5, 0.5, 1] }, keywords: [] }
  const sources = { byGuid: new Map([[guid, { kind: 'material' }]]), materialSources: new Map([[guid, material]]) }
  const budget = { remaining: 50_000, remainingPixels: 100 }
  const assignment = { name, guid, fileID }
  const file = await fileInfo(root, relative)
  const ambiguous = await restorePrefabMaterials(file, [assignment, { ...assignment, guid: '2'.repeat(32) }],
    sources, root, null, budget)
  assert.equal(ambiguous.changed, false)
  assert.ok(ambiguous.issues.includes('unity-prefab-slot-unavailable'))
  assert.deepEqual(await readFile(file.path), bytes)
  const restored = await restorePrefabMaterials(file, [assignment], sources, root, null, budget)
  assert.equal(restored.bindings.slots, 1)
  assert.equal(restored.bindings.status, 'partial')
  assert.ok(restored.issues.includes('texture-reference-missing'))
  assert.deepEqual(restored.sources, [])
  const result = bundleGlbParts(await readFile(file.path))
  assert.deepEqual(result.document.materials[0].pbrMetallicRoughness.baseColorTexture,
    original.document.materials[0].pbrMetallicRoughness.baseColorTexture)
  assert.deepEqual(result.document.images, original.document.images)
  assert.deepEqual(result.data, original.data)
})
