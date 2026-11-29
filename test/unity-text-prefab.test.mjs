import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { bundleGlbParts } from '../core/conversion/unity/bundle-glb-parts.mjs'
import { unityTextPrefabEntries } from './fixtures/unity-text-prefab.mjs'
import { writeUnityFixture } from './fixtures/unitypackage.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

test('engine-free Unity import binds a text Prefab, exact Mesh and material into one Defold object', { timeout: 35_000 }, async t => {
  const root = await testDirectory(t)
  const destination = join(root, 'Handoff')
  await mkdir(destination)
  const path = await writeUnityFixture(join(root, 'Prefab.unitypackage'), unityTextPrefabEntries())
  const original = await readFile(path)
  const packaged = process.env.ASSET_VIEWER_TEST_PACKAGED_DIR
  const env = { ASSET_VIEWER_BLENDER_BATCH_SCRIPT: join(root, 'unused.py') }
  const app = packaged ? await startServer(root, { ...env, ELECTRON_RUN_AS_NODE: '1' }, {
    executable: join(resolve(packaged), 'Asset Viewer.exe'),
    entry: join(resolve(packaged), 'resources/app.asar/server.mjs'),
  }) : await startServer(root, env)
  try {
    const post = async (url, payload, status) => {
      const response = await app.post(url, payload)
      const result = await response.json()
      assert.equal(response.status, status, JSON.stringify(result))
      return result
    }
    const wait = async id => {
      for (let check = 0; check < 100; check++) {
        const { job } = await (await app.request('/api/index/jobs/' + id)).json()
        if (job?.status === 'completed') return job
        assert.ok(['pending', 'running'].includes(job?.status), job?.error)
        await delay(65)
      }
      assert.fail('Unity fixture import did not complete')
    }
    const { package: input } = await post('/api/index/packages/inspect', { path }, 200)
    const { job } = await post('/api/index/packages/import', { path, hash: input.hash, formats: ['glb'], mode: 'engineless' }, 202)
    const completed = await wait(job.id)
    const { directory, report, scanJobId } = completed.result
    await wait(scanJobId)
    assert.deepEqual(report.export.nativePrefabs, { converted: 1, requiresEngine: 3, collisionShapes: 2 })
    const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'))
    const named = name => manifest.assets.find(asset => asset.sourcePath === 'Assets/' + name)
    const artifact = name => named(name).exports.find(file => file.role === 'prefab')
    const solid = artifact('Solid.prefab')
    assert.equal(solid.method, 'unity-text-prefab')
    assert.equal(solid.status, 'converted')
    assert.ok(solid.issues.includes('unity-prefab-collision-partial'))
    assert.deepEqual(solid.materialBindings, { status: 'bound', slots: 1, channels: ['baseColor'] })
    assert.equal(artifact('Missing.prefab').issue, 'unity-prefab-mesh-reference')
    assert.equal(artifact('Rigged.prefab').issue, 'unity-prefab-components-unsupported')
    assert.equal(artifact('Missing.prefab').path, undefined)
    const missingMap = artifact('MissingImage.prefab')
    assert.equal(missingMap.status, 'requires-engine')
    assert.equal(missingMap.path, undefined)
    assert.equal(missingMap.issue, 'unity-prefab-material-unsupported')
    assert.ok(missingMap.issues.includes('texture-reference-missing'))
    const { document, data } = bundleGlbParts(await readFile(join(directory, solid.path)))
    assert.deepEqual(document.nodes[0].children, [1])
    assert.deepEqual(document.nodes[1].translation, [-2, 1, -3])
    const [primitive] = document.meshes[0].primitives
    const view = id => document.bufferViews[document.accessors[id].bufferView]
    const indices = view(primitive.indices).byteOffset
    const uv = view(primitive.attributes.TEXCOORD_0).byteOffset
    assert.deepEqual([0, 4, 8].map(offset => data.readUInt32LE(indices + offset)), [0, 2, 1])
    assert.deepEqual([0, 4, 8, 12, 16, 20].map(offset => data.readFloatLE(uv + offset)), [0, 1, 1, 1, 0, 0])
    const material = document.materials[primitive.material].pbrMetallicRoughness
    assert.equal(material.metallicFactor, 0.25)
    assert.equal(material.roughnessFactor, 0.25)
    const image = document.images[document.textures[material.baseColorTexture.index].source]
    const { byteOffset, byteLength } = document.bufferViews[image.bufferView]
    assert.deepEqual(data.subarray(byteOffset, byteOffset + byteLength), await readFile(join(directory, named('Paint.png').output)))
    const { project, collections } = await post('/api/index/jobs/' + job.id + '/prepare-defold', {}, 201)
    const route = '/api/index/projects/' + project.id
    const query = '?collection=' + collections[0].id
    const plan = await post(route + '/handoff-plan' + query, { destination }, 200)
    assert.equal(plan.native.physics, '3D')
    assert.equal(plan.ready, 1, JSON.stringify(plan.entries))
    const modelId = plan.entries[0].source.id
    const opened = await post('/api/index/assets/' + modelId + '/open', {}, 200)
    assert.equal(opened.assetId, modelId)
    const related = (folder, file) => app.request('/api/index/viewer/' + folder + '/' + file)
    const response = await related(opened.folder.id, opened.fileId)
    const group = await response.json()
    assert.equal(response.status, 200, JSON.stringify(group))
    assert.equal(group.asset.id, modelId)
    const paint = group.members.find(file => file.name === 'Paint.png' && file.role === 'texture' && file.assetId)
    assert.ok(paint, JSON.stringify(group.members))
    assert.notEqual(paint.path.split('/')[0], group.asset.path.split('/')[0])
    const materialDescription = group.members.find(file => file.role === 'material' && file.document)
    assert.ok(materialDescription)
    const materialResponse = await app.request('/api/index/assets/' + modelId + '/related-document?' +
      new URLSearchParams({ path: materialDescription.document }))
    assert.equal(materialResponse.status, 200)
    const ordinaryFolder = await post('/api/folder', { path: opened.folder.root }, 200)
    assert.equal((await related(ordinaryFolder.id, opened.fileId)).status, 404)
    assert.equal((await related(opened.folder.id, 'wrong-file')).status, 404)
    const texture = await post('/api/index/assets/' + paint.assetId + '/open', {}, 200)
    assert.equal(texture.assetId, paint.assetId)
    const textureGroup = await (await related(texture.folder.id, texture.fileId)).json()
    assert.equal(textureGroup.asset.id, paint.assetId)
    assert.deepEqual(plan.entries[0].defold.collisionIssues, ['collision-partial'])
    const [box, hull] = plan.entries[0].defold.shapes
    assert.deepEqual(box.center, [-3, 1, -3])
    assert.equal(hull.type, 'hull')
    assert.deepEqual(hull.center, [-2, 1, -3])
    assert.equal(hull.data.length, 12)
    assert.equal(Math.max(...hull.data.filter((_, index) => index % 3 === 2)), 2)
    const published = await post(route + '/handoff' + query, { destination, key: plan.key }, 201)
    assert.equal(published.native.objects[0].collisionShapeCount, 2)
    assert.equal(published.native.compatibility, process.env.ASSET_VIEWER_DEFOLD_BOB ? 'bob-build-pass' : 'bob-not-run')
    await post('/api/index/libraries/' + group.asset.libraryId + '/scan', {}, 200)
    assert.equal((await related(opened.folder.id, opened.fileId)).status, 404)
    assert.deepEqual(await readFile(path), original)
  } finally {
    await app.close()
  }
})
