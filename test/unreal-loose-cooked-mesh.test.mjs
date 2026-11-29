import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout } from 'node:timers/promises'
import { looseMeshResult, looseMeshRevision } from '../core/engines/unreal/decoder/mesh-protocol.mjs'
import { readFbxGeometry } from './fixtures/blender-model.mjs'
import { cookedMaterial } from './fixtures/unreal-cooked-material.mjs'
import { cookedStaticMesh } from './fixtures/unreal-cooked-static-mesh.mjs'
import { cookedTexture } from './fixtures/unreal-cooked-texture.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

const jobs = '/api/index/jobs/'
const readJSON = async path => JSON.parse(await readFile(path, 'utf8'))

async function post(server, route, data, status = 200) {
  const response = await server.post(route, data)
  const result = await response.json()
  assert.equal(response.status, status, JSON.stringify(result))
  return result
}

async function waitJob(server, id) {
  const deadline = Date.now() + 35_000
  while (Date.now() < deadline) {
    const { job } = await (await server.request(jobs + id)).json()
    if (!['pending', 'running'].includes(job.status)) return job
    await setTimeout(85)
  }
  assert.fail('Cooked mesh job did not finish')
}

function glb(bytes) {
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF')
  assert.equal(bytes.readUInt32LE(8), bytes.length)
  const jsonLength = bytes.readUInt32LE(12)
  return { json: JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength)), bin: bytes.subarray(28 + jsonLength) }
}

function accessor(document, bin, index, reader, stride) {
  const field = document.accessors[index]
  const start = document.bufferViews[field.bufferView].byteOffset
  const components = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[field.type]
  return Array.from({ length: field.count * components }, (_, i) => bin[reader](start + i * stride))
}

test('cooked mesh worker metadata can only address bounded numbered geometry and disjoint sections', () => {
  const section = { slot: 0, firstIndex: 0, triangles: 1, name: null, material: '/Game/Panel', collision: true }
  const lod = { lod: 0, vertices: 3, uvs: 1, colors: false, indices: 3, size: 156, tangentsQuantized: false,
    file: '../outside', sections: [section] }
  const report = { protocol: 1, status: 'completed', meshDecoder: looseMeshRevision,
    entries: [{ index: 0, issue: null, mesh: { lods: [lod], missing: [] } }] }
  assert.equal(looseMeshResult(report, 1).entries[0].lods[0].file, '00000-0.mesh')
  assert.equal(looseMeshResult(report, 2), null)
  for (const changed of [{ size: 96 * 1024 ** 2 }, { sections: [section, section] }, { lod: 2 },
    { sections: [{ ...section, material: '/Game/../Escape' }] }]) {
    report.entries[0].mesh.lods[0] = { ...lod, ...changed }
    assert.equal(looseMeshResult(report, 1), null)
  }
})

test('loose UE4 cooked collision is extracted without the render worker and reports an absent sidecar', async t => {
  const root = await testDirectory(t)
  const content = join(root, 'Content')
  await mkdir(content)
  const complete = cookedStaticMesh({ name: 'SM_Physics', body: {} })
  const [headerOnly] = cookedStaticMesh({ name: 'SM_NoExports', body: {} })
  await Promise.all([...complete, headerOnly].map(file => writeFile(join(content, file.path), file.content)))
  const server = await startServer(root, { ASSET_VIEWER_CUE4PARSE: join(root, 'missing-worker'), ASSET_VIEWER_UE_VIEWER: '' })
  try {
    const { package: source } = await post(server, '/api/index/packages/inspect', { path: content })
    const { job: queued } = await post(server, '/api/index/packages/import',
      { path: content, hash: source.hash, mode: 'engineless' }, 202)
    const job = await waitJob(server, queued.id)
    assert.equal(job.status, 'completed', job.error)
    const { directory, report } = job.result
    assert.equal(report.unrealCooked.meshes.issue, 'unreal-loose-meshes-unavailable')
    assert.deepEqual(report.unrealCooked.meshes.collision, { assets: 1, shapes: 4, glb: 1, incomplete: 1 })
    const { assets } = await readJSON(join(directory, 'manifest.json'))
    const valid = assets.find(entry => entry.sourcePath === 'SM_Physics.uasset')
    const absent = assets.find(entry => entry.sourcePath === 'SM_NoExports.uasset')
    assert.deepEqual(valid.exports.map(item => item.role), ['collision-shapes', 'collision-preview'])
    assert.equal(absent.collisionIssue, 'unreal-cooked-collision-export-missing')
    assert.deepEqual(absent.exports, [])
    assert.equal((await waitJob(server, job.result.scanJobId)).status, 'completed')
    const indexed = await (await server.request('/api/index/search?q=SM_Physics-Collision.glb')).json()
    const route = '/api/index/assets/' + indexed.assets[0].id
    const group = await (await server.request(route + '/related')).json()
    assert.equal(group.packageStatus, 'linked')
    const collision = group.members.find(part => part.role === 'collision' && part.status === 'document')
    const url = route + '/related-document?' + new URLSearchParams({ path: collision.document })
    const details = await (await server.request(url)).json()
    assert.equal(details.data.shapes.length, 4)
    assert.equal((await server.request(route + '/related-document?path=manifest.json')).status, 404)
    const path = join(directory, collision.document)
    const original = await readFile(path, 'utf8')
    await writeFile(path, original.replace('"version": 1', '"version": 2'))
    assert.equal((await server.request(url)).status, 409)
    await writeFile(join(directory, 'dependencies.json'), '[]')
    assert.equal((await (await server.request(route + '/related')).json()).packageStatus, 'report-unavailable')
  } finally { await server.close() }
})

test('versioned cooked StaticMesh import preserves two LODs and publishes a textured preview and verified export',
  { skip: process.env.ASSET_VIEWER_TEST_CUE4PARSE !== '1', timeout: 65_000 }, async t => {
    const root = await testDirectory(t)
    const content = join(root, 'Content')
    const example = join(content, 'Example')
    const destination = join(root, 'Export')
    await mkdir(example, { recursive: true })
    await mkdir(destination)
    const texturePath = '/Game/Example/T_Paint'
    const fixtures = [
      ...cookedStaticMesh({ name: 'SM_Panel', external: true, body: { pointOnly: true } }),
      ...cookedStaticMesh({ name: 'SM_Damaged', invalidIndex: true, split: false, body: { wrongOwner: true } }),
      ...cookedStaticMesh({ name: 'SM_Unrelated', rootClass: '/Script/Other' }),
      ...cookedMaterial({ name: 'M_Base', split: false }),
      ...cookedMaterial({ name: 'MI_Panel', parent: ['/Game/Example/M_Base'],
        textures: [{ parameter: 'BaseColor', value: texturePath }], streaming: [{ path: texturePath }] }),
      ...cookedTexture({ name: 'T_Paint', format: 'PF_G8', width: 1, height: 1, pixels: Buffer.from([47]), external: true }),
    ]
    await Promise.all(fixtures.map(file => writeFile(join(example, file.path), file.content)))
    const server = await startServer(root, { ASSET_VIEWER_UE_VIEWER: '' })
    try {
      const { package: source } = await post(server, '/api/index/packages/inspect', { path: content })
      const nativeBlender = process.env.ASSET_VIEWER_TEST_NATIVE_BLENDER === '1'
      const options = { path: content, hash: source.hash, formats: nativeBlender ? ['fbx', 'glb'] : ['glb'] }
      const enqueue = async () => waitJob(server, (await post(server, '/api/index/packages/import', options, 202)).job.id)
      const job = await enqueue()
      assert.equal(job.status, 'completed', job.error)
      const { report, directory, scanJobId } = job.result
      assert.deepEqual(report.unrealCooked.meshes, {
        meshes: 2, gltf: 3, texturedGltf: 3, missingLods: 1, skipped: 0, failed: 0,
        collision: { assets: 1, shapes: 4, glb: 1, incomplete: 1 },
        derivatives: { fbx: nativeBlender ? 3 : 0, glb: 3 },
      })
      assert.equal((await waitJob(server, scanJobId)).status, 'completed')
      const manifest = await readJSON(join(directory, 'manifest.json'))
      const row = name => manifest.assets.find(asset => asset.sourcePath === 'Example/' + name + '.uasset')
      const panel = row('SM_Panel')
      const products = panel.exports.filter(item => item.format === 'glb' && item.role === 'model')
      assert.deepEqual(products.map(item => [item.lod, item.metrics.triangles, item.metrics.textures]), [[0, 2, 1], [1, 1, 1]])
      const assetSearch = await (await server.request('/api/index/search?q=SM_Panel&limit=50')).json()
      const [base, lower] = products.map(product => assetSearch.assets.find(row => row.path === product.path))
      const related = await (await server.request('/api/index/assets/' + lower.id + '/related')).json()
      assert.equal(related.primaryId, base.id)
      assert.ok(related.members.some(part => part.assetId === base.id && part.lod === 0))
      const material = related.members.find(part => part.role === 'material' && part.status === 'document')
      const texture = related.members.find(part => part.role === 'texture' && part.assetId)
      assert.ok(material)
      assert.ok(texture)
      assert.ok(related.edges.some(edge => edge.from === lower.path && edge.to === material.path && edge.evidence === 'package-link'))
      assert.ok(related.edges.some(edge => edge.from === material.path && edge.to === texture.path && edge.evidence === 'package-link'))
      const collision = panel.exports.find(item => item.role === 'collision-shapes')
      const previewCollision = panel.exports.find(item => item.role === 'collision-preview')
      assert.equal(previewCollision.settingsPath, collision.path)
      const physics = await readJSON(join(directory, collision.path))
      assert.equal(physics.body, 'BodySetup_0')
      assert.equal(physics.traceMode, 'CTF_UseSimpleAndComplex')
      assert.deepEqual(physics.shapes.map(shape => shape.type), ['box', 'sphere', 'capsule', 'convex'])
      assert.equal(physics.shapes[3].indexSource, 'convex-hull')
      assert.deepEqual(physics.previewOmitted, [])
      const collisionDocument = glb(await readFile(join(directory, previewCollision.path))).json
      assert.deepEqual(collisionDocument.nodes.map(node => node.extras.collisionShape), ['box', 'sphere', 'capsule', 'convex'])
      assert.ok(row('SM_Damaged').issues.includes('unreal-cooked-mesh-lods-incomplete'))
      assert.equal(row('SM_Damaged').collisionIssue, 'unreal-cooked-collision-layout')
      assert.deepEqual(row('SM_Damaged').exports.filter(item => item.format === 'glb').map(item => item.lod), [1])
      assert.equal(row('SM_Unrelated').exports.length, 0)
      const { json, bin } = glb(await readFile(join(directory, products[0].path)))
      const [trim, paint] = json.meshes[0].primitives
      assert.deepEqual(json.materials.map(item => [item.name, item.extras.unrealMaterialSlot]), [['Trim', 1], ['Paint', 0]])
      assert.equal(paint.extras.unrealCollisionEnabled, true)
      assert.equal(json.materials[paint.material].pbrMetallicRoughness.baseColorTexture.index, 0)
      assert.equal(json.images[0].mimeType, 'image/png')
      assert.deepEqual(accessor(json, bin, trim.attributes.POSITION, 'readFloatLE', 4), [0, 0, 0, 0, 0, 1, 2, 0, 0, 2, 0, 1])
      assert.deepEqual(accessor(json, bin, trim.attributes.TEXCOORD_1, 'readFloatLE', 4), [0.25, 0.75, 0.5, 1, 1, 0, 0.75, 0.25])
      assert.deepEqual(accessor(json, bin, trim.indices, 'readUInt16LE', 2), [0, 1, 2])
      assert.deepEqual(accessor(json, bin, paint.indices, 'readUInt16LE', 2), [2, 1, 3])
      assert.ok(accessor(json, bin, trim.attributes.NORMAL, 'readFloatLE', 4)[1] > 0.99)
      assert.equal(accessor(json, bin, trim.attributes.TANGENT, 'readFloatLE', 4)[3], -1)
      assert.ok(Math.abs(accessor(json, bin, trim.attributes.COLOR_0, 'readFloatLE', 4)[0] - 100 / 255) < 1e-7)
      if (nativeBlender) {
        const fbx = panel.exports.filter(item => item.format === 'fbx').map(item => join(directory, item.path))
        assert.deepEqual(await readFbxGeometry(fbx), [[2, 2, 1, 2], [1, 2, 1, 1]])
      }
      const { assets: indexed } = await (await server.request('/api/index/search?kind=model&library=' + job.result.library.id)).json()
      assert.ok(indexed.some(item => item.path === products[0].path))
      assert.ok(indexed.some(item => item.path === previewCollision.path))
      const [linkedBase, linkedLower] = products.map(product => indexed.find(row => row.path === product.from))
      const paintTexture = row('T_Paint').exports.find(artifact => artifact.format === 'png')
      const asset = manifest.assets.indexOf(panel)
      const route = jobs + job.id
      const defold = await post(server, route + '/prepare-defold', {}, 201)
      const handoff = '/api/index/projects/' + defold.project.id
      const collection = '?collection=' + defold.collections[0].id
      const defoldPlan = await post(server, handoff + '/handoff-plan' + collection, { destination })
      const plannedModel = defoldPlan.entries.find(entry => entry.source.id === linkedBase.id && entry.entry)
      assert.ok(plannedModel)
      assert.equal(defoldPlan.native.physics, '3D')
      assert.deepEqual(plannedModel.defold.shapes.map(shape => shape.type), ['box', 'sphere', 'capsule', 'hull'])
      assert.equal(plannedModel.defold.collisionSha256, collision.sha256)
      const excluded = [linkedLower.path, base.path, lower.path, previewCollision.path, paintTexture.path]
      assert.ok(!defoldPlan.entries.some(entry => excluded.includes(entry.source.path)))
      const native = await post(server, handoff + '/handoff' + collection, { destination, key: defoldPlan.key }, 201)
      const converted = native.native.objects.find(object => object.sourceId === linkedBase.id)
      assert.equal(converted.type, 'model')
      assert.ok((await readFile(join(native.directory, converted.component), 'utf8')).includes('/' + paintTexture.path + '"'))
      assert.equal(converted.collisionShapeCount, 4)
      const collisionObject = await readFile(join(native.directory, converted.collision), 'utf8')
      assert.deepEqual([...collisionObject.matchAll(/shape_type: (TYPE_[A-Z]+)/g)].map(match => match[1]),
        ['TYPE_BOX', 'TYPE_SPHERE', 'TYPE_CAPSULE', 'TYPE_HULL'])
      assert.match(await readFile(join(native.directory, converted.prototype), 'utf8'), /component: ".*\.collisionobject"/)
      const descriptor = join(directory, collision.path)
      const originalDescriptor = await readFile(descriptor)
      const damagedDescriptor = Buffer.from(originalDescriptor)
      damagedDescriptor[damagedDescriptor.indexOf('cm')] = 'm'.charCodeAt(0)
      await writeFile(descriptor, damagedDescriptor)
      await post(server, handoff + '/handoff' + collection, { destination, key: defoldPlan.key }, 409)
      const damagedPlan = await post(server, handoff + '/handoff-plan' + collection, { destination })
      assert.deepEqual(damagedPlan.entries.find(entry => entry.source.id === linkedBase.id).defold.collisionIssues,
        ['collision-unavailable'])
      await writeFile(descriptor, originalDescriptor)
      const [damagedPreview] = row('SM_Damaged').exports.filter(item => item.format === 'glb' && item.role === 'model')
      const other = defoldPlan.entries.find(entry => [damagedPreview.path, damagedPreview.from].includes(entry.source.path))
      assert.ok(other?.entry, JSON.stringify(defoldPlan.entries.map(entry => [entry.source.path, entry.issue])))
      assert.equal(other.defold?.shapes, undefined)
      assert.deepEqual(other.defold?.collisionIssues, ['collision-unavailable'])
      const { project: budgeted } = await post(server, handoff, {
        ...defold.project, platform: 'HTML5', limits: { maxTriangles: 1 },
      })
      const optimized = await post(server, handoff + '/handoff-plan' + collection, { destination })
      const chosen = optimized.entries.find(entry => entry.source.id === linkedBase.id)
      assert.deepEqual(chosen.optimization, { fromLod: 0, toLod: 1, path: linkedLower.path, fromTriangles: 2, triangles: 1 })
      assert.equal(chosen.defold.collisionSha256, collision.sha256)
      assert.ok(chosen.entry.endsWith('/' + linkedLower.path))
      assert.ok(!chosen.files.some(path => path.endsWith('/' + linkedBase.path)))
      const optimizedExport = await post(server, handoff + '/handoff' + collection, { destination, key: optimized.key }, 201)
      const optimizedObject = optimizedExport.native.objects.find(object => object.sourceId === linkedBase.id)
      assert.equal(optimizedObject.collisionShapeCount, 4)
      assert.match(await readFile(join(optimizedExport.directory, optimizedObject.component), 'utf8'), /texture: ".*\.png"/)
      assert.deepEqual(await readFile(join(optimizedExport.directory, chosen.entry)), await readFile(join(directory, linkedLower.path)))
      if (process.env.ASSET_VIEWER_DEFOLD_BOB) {
        assert.equal(optimizedExport.native.compatibility, 'bob-build-pass')
        assert.equal(optimizedExport.native.bob.platform, 'wasm-web')
        t.diagnostic('Bob ' + optimizedExport.native.bob.version + ' compiled the budgeted LOD for HTML5')
      }
      await post(server, handoff + '/members' + collection, { action: 'add', assetIds: [linkedLower.id] })
      const explicit = await post(server, handoff + '/handoff-plan' + collection, { destination })
      assert.equal(explicit.entries.find(entry => entry.source.id === linkedBase.id).issue, 'budget-fail')
      assert.ok(explicit.entries.find(entry => entry.source.id === linkedLower.id).entry)
      await post(server, handoff + '/members' + collection, { action: 'remove', assetIds: [linkedLower.id] })
      await post(server, handoff, { ...budgeted, limits: {} })
      const unlimited = await post(server, handoff + '/handoff-plan' + collection, { destination })
      assert.equal(unlimited.entries.find(entry => entry.source.id === linkedBase.id).entry, plannedModel.entry)
      const plan = await post(server, route + '/export-plan', { destination, asset })
      assert.equal(plan.unresolved, 0)
      const exported = await post(server, route + '/export', { destination, asset, key: plan.key }, 201)
      const exportedManifest = await readJSON(join(exported.directory, 'manifest.json'))
      assert.deepEqual(exportedManifest.assets.map(item => item.sourcePath).sort(), [
        'M_Base.uasset', 'MI_Panel.uasset', 'MI_Panel.uexp', 'SM_Panel.uasset', 'SM_Panel.uexp', 'SM_Panel.ubulk',
        'T_Paint.uasset', 'T_Paint.ubulk', 'T_Paint.uexp',
      ].map(name => 'Example/' + name).sort())
      for (const artifact of [collision, previewCollision]) {
        assert.deepEqual(await readFile(join(exported.directory, artifact.path)), await readFile(join(directory, artifact.path)))
      }
      for (const file of fixtures) assert.deepEqual(await readFile(join(example, file.path)), file.content)
      assert.equal((await enqueue()).result.reused, true)
      const { project: current } = await (await server.request(handoff)).json()
      await post(server, handoff, { ...current, limits: { maxTriangles: 1 } })
      const reviewed = await post(server, handoff + '/handoff-plan' + collection, { destination })
      const lowerPath = join(directory, linkedLower.path)
      const lowerBytes = await readFile(lowerPath)
      await writeFile(lowerPath, Buffer.concat([lowerBytes, Buffer.from([0])]))
      await post(server, handoff + '/handoff' + collection, { destination, key: reviewed.key }, 409)
      const rejected = await post(server, handoff + '/handoff-plan' + collection, { destination })
      assert.equal(rejected.entries.find(entry => entry.source.id === linkedBase.id).issue, 'budget-fail')
      await writeFile(lowerPath, lowerBytes)
      const previewPath = join(directory, previewCollision.path)
      const changed = await readFile(previewPath)
      changed[changed.length - 1] ^= 1
      await writeFile(previewPath, changed)
      assert.match((await enqueue()).error, /Сохранённый импорт Unreal повреждён/)
    } finally { await server.close() }
  })
