import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { setTimeout } from 'node:timers/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { fileURLToPath } from 'node:url'
import { encodePngScanlines } from '../core/files/png.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'
import { checker, model } from '../examples/defold-demo/media.mjs'
import { restoreViewerMaterials } from '../core/engines/defold/unreal-materials.mjs'
import { defoldPackageBatches } from '../core/catalog/projects/handoff/package-batches.mjs'
import { linkedUnrealModel } from '../core/catalog/projects/handoff/unreal-linked.mjs'
import { unityEntries, writeUnityFixture } from './fixtures/unitypackage.mjs'

const cli = fileURLToPath(new URL('../scripts/asset-viewer.mjs', import.meta.url))
const execute = promisify(execFile)
const triangle = 'v 0 0 0\nv 1 0 0\nv 0 0 1\nf 1 2 3\n'
const png = encodePngScanlines(2, 2, Buffer.alloc(14))
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

test('Defold package collections keep model sizes and object counts within each batch', () => {
  const model = (id, size) => ({ id, kind: 'model', size: size * 1024 ** 2 })
  const images = Array.from({ length: 101 }, (_, id) => ({ id, kind: 'image', size: 64 * 1024 ** 2 }))
  assert.deepEqual(defoldPackageBatches([model('A', 64), model('B', 48), model('C', 24)])
    .map(group => group.map(asset => asset.id)), [['A'], ['B', 'C']])
  assert.deepEqual(defoldPackageBatches(images).map(group => group.length), [100, 1])
  assert.deepEqual(defoldPackageBatches([model('large', 120), model('small', 1)]).map(group => group.length), [1, 1])
})

test('Defold chooses the exact linked Unreal model only while its recorded dependencies match the library', async t => {
  const root = await testDirectory(t)
  const packed = { path: 'Previews/Panel.glb', role: 'model', format: 'glb', lod: 0, method: 'unreal-source-mesh' }
  const linked = { path: 'Models/Panel-materials.gltf', role: 'model', format: 'gltf', lod: 0,
    method: 'unreal-source-mesh-material-binding' }
  const buffer = { path: 'Models/Panel.bin' }
  const image = { path: 'Textures/Paint.png' }
  packed.from = linked.path
  await Promise.all(['Models', 'Textures', 'Previews'].map(folder => mkdir(join(root, folder))))
  const rows = new Map(await Promise.all([packed, linked, buffer, image].map(async file => {
    const bytes = Buffer.from(file.path)
    const hash = digest(bytes)
    file.sha256 = hash
    await writeFile(join(root, file.path), bytes)
    const { size, mtimeMs: mtime, ctimeMs: ctime } = await stat(join(root, file.path))
    return [file.path, { id: file.path, path: file.path, size, mtime, ctime, hash }]
  })))
  const metrics = { vertices: 3, triangles: 1, meshes: 1, materials: 1, textures: 1, hasUV: true, skins: 0, animations: 0, bones: 0 }
  const dependencies = [{ role: 'buffer', status: 'available', path: buffer.path },
    { role: 'image', status: 'available', path: image.path, dimensions: { width: 1, height: 1 } }]
  const index = {
    assetPaths: (_, paths) => paths.map(path => rows.get(path)).filter(Boolean),
    inspect: id => ({ analysis: { metrics, dependenciesComplete: true, dependencies: id === linked.path ? dependencies : [] } }),
  }
  const managed = { directory: root, assets: [{ exports: [packed, linked, buffer] }, { exports: [image] }] }
  const library = { id: 'fixture', root }
  const select = (candidate = packed) => linkedUnrealModel(index, managed, library, new AbortController().signal)(candidate, [linked])
  assert.equal(await select(), linked)
  const unrelated = { ...packed, from: 'Models/Other-materials.gltf' }
  assert.equal(await select(unrelated), unrelated)
  image.sha256 = digest('different texture')
  assert.equal(await select(), packed)
  image.sha256 = rows.get(image.path).hash
  await writeFile(join(root, image.path), 'changed since scan')
  assert.equal(await select(), packed)
})

test('Defold repairs a legacy UE Viewer copy using verified texture paths and original geometry bytes', async t => {
  const root = await testDirectory(t)
  const { document, binary } = model(false, { external: true })
  document.materials[0].pbrMetallicRoughness = {}
  document.images = []
  document.textures = []
  const primitive = document.meshes[0].primitives[0]
  document.accessors[primitive.attributes.POSITION].min[0] = -41.999
  for (const key of ['NORMAL', 'TANGENT']) {
    const view = document.bufferViews[document.accessors[primitive.attributes[key]].bufferView]
    binary.fill(0, view.byteOffset, view.byteOffset + 12)
  }
  const original = Buffer.from(binary)
  const input = { entry: 'legacy/model.gltf.source', files: ['legacy/Panel.bin', 'textures/color.png', 'textures/normal.png'],
    unrealMaterials: [{ ordinal: 0, baseColor: 'textures/color.png', normal: 'textures/normal.png' }] }
  await Promise.all(['legacy', 'textures', 'objects'].map(folder => mkdir(join(root, folder))))
  await Promise.all([writeFile(join(root, input.entry), JSON.stringify(document)), writeFile(join(root, 'legacy/Panel.bin'), binary),
    writeFile(join(root, 'textures/color.png'), png), writeFile(join(root, 'textures/normal.png'), png)])
  const output = await restoreViewerMaterials(root, input, 'objects/material-bound.gltf', async (name, bytes) => {
    const path = 'objects/' + name
    await writeFile(join(root, path), bytes, { flag: 'wx' })
    return path
  })
  const restored = JSON.parse(await readFile(join(root, output.entry), 'utf8'))
  const { attributes } = restored.meshes[0].primitives[0]
  assert.equal(attributes.POSITION, primitive.attributes.POSITION)
  assert.equal(attributes.TEXCOORD_0, primitive.attributes.TEXCOORD_0)
  assert.equal(restored.accessors[attributes.POSITION].min[0], -42)
  assert.notEqual(attributes.NORMAL, primitive.attributes.NORMAL)
  assert.notEqual(attributes.TANGENT, primitive.attributes.TANGENT)
  assert.deepEqual(restored.images.map(image => image.uri), ['../textures/color.png', '../textures/normal.png'])
  assert.deepEqual(await readFile(join(root, 'legacy/Panel.bin')), original)
})

test('project handoff publishes verified files, keeps relative dependencies and rejects stale or protected plans', async t => {
  const root = await testDirectory(t)
  const source = join(root, 'source')
  const destination = join(root, 'destination')
  const textures = join(source, 'Textures')
  await Promise.all([mkdir(textures, { recursive: true }), mkdir(destination)])
  const original = {
    'Pine.obj': Buffer.from('mtllib Pine.mtl\n' + triangle),
    'Pine.mtl': Buffer.from('newmtl forest\nmap_Kd Textures/Pine.png\n'),
    'Textures/Pine.png': png,
    'Outside.obj': Buffer.from('mtllib ../External.mtl\n' + triangle),
    'Heavy.obj': Buffer.from(triangle + 'f 3 2 1\n'),
    'Native.uasset': Buffer.from('Native fixture bytes'),
  }
  await Promise.all(Object.entries(original).map(([path, bytes]) => writeFile(join(source, path), bytes)))
  const app = await startServer(root, { ASSET_VIEWER_DEFOLD_BOB: '', ASSET_VIEWER_DEFOLD_BOBS: '' })
  try {
    const post = async (path, input, status = 200, headers) => {
      const response = await app.post(path, input, headers)
      assert.equal(response.status, status, await response.clone().text())
      return response.json()
    }
    const read = async path => {
      const response = await app.request(path)
      assert.equal(response.status, 200)
      return response.json()
    }
    const { library } = await post('/api/index/libraries', { path: source }, 201)
    await post('/api/index/libraries/' + library.id + '/scan', {})
    const { assets } = await read('/api/index/search?library=' + library.id)
    const settings = { name: 'Forest', engine: 'unity', libraryIds: [library.id], limits: { maxTriangles: 1 } }
    const { project } = await post('/api/index/projects', settings, 201)
    const url = '/api/index/projects/' + project.id
    const { collections: [collection] } = await read(url)
    const query = '?collection=' + collection.id
    const ids = assets.filter(item => item.ext === 'obj' || item.ext === 'uasset' || item.ext === 'png').map(item => item.id)
    await post(url + '/members' + query, { action: 'add', assetIds: ids })
    const preview = url + '/handoff-plan' + query
    const publish = url + '/handoff' + query
    await post(preview, { destination }, 403, { Origin: 'http://external.invalid' })
    await post(preview, { destination: source }, 400)
    await post(preview, { destination: join(root, 'fab') }, 400)
    await post(publish, { destination }, 400)
    const plan = await post(preview, { destination })
    assert.deepEqual(await readdir(destination), [])
    assert.equal(plan.folder, 'Assets/AssetViewer')
    assert.deepEqual([plan.ready, plan.skipped, plan.files.length], [2, 3, 3])
    assert.deepEqual(Object.fromEntries(plan.entries.filter(item => item.issue).map(({ source, issue }) => [source.name, issue])),
      { 'Heavy.obj': 'budget-fail', 'Outside.obj': 'missing-dependency', 'Native.uasset': 'convert-format' })
    const files = plan.files.map(file => file.path.replace('Assets/AssetViewer/' + library.id + '/', ''))
    assert.deepEqual(files.sort(), ['Pine.mtl', 'Pine.obj', 'Textures/Pine.png'])
    const args = ['project-handoff', project.id, collection.id, '--destination', destination, '--json']
    const env = { ...process.env, ASSET_VIEWER_DATA_DIR: join(root, 'data'), FAB_ASSETS_ROOT: join(root, 'fab') }
    const command = async (...options) => JSON.parse((await execute(process.execPath, [cli, ...args, ...options],
      { env, windowsHide: true })).stdout)
    assert.equal((await command()).key, plan.key)
    const copied = await command('--plan-key', plan.key)
    assert.ok(copied.directory.startsWith(destination))
    const manifest = JSON.parse(await readFile(join(copied.directory, 'asset-viewer-handoff.json'), 'utf8'))
    assert.deepEqual(manifest.files, plan.files)
    assert.equal(manifest.destination, undefined)
    for (const file of manifest.files) {
      const relative = file.path.replace('Assets/AssetViewer/' + library.id + '/', '')
      const bytes = await readFile(join(copied.directory, file.path))
      assert.deepEqual(bytes, original[relative])
      assert.equal(digest(bytes), file.sha256)
    }
    for (const [path, bytes] of Object.entries(original)) assert.deepEqual(await readFile(join(source, path)), bytes)
    const before = await readdir(destination)
    await writeFile(join(source, 'Pine.mtl'), 'newmtl forest\nmap_Kd Textures/Missing.png\n')
    await post(publish, { destination, key: plan.key }, 409)
    assert.deepEqual(await readdir(destination), before)
    const game = join(root, 'game')
    await mkdir(game)
    const config = '[project]\ntitle = Existing Game\n[physics]\ntype = 3D\n'
    const defoldProject = join(game, 'game.project')
    await Promise.all([writeFile(defoldProject, config), writeFile(join(game, 'Main.collection'), 'name: "main"\n')])
    const defoldTarget = { version: '1.14.1', sha1: 'a'.repeat(40) }
    const connected = { ...settings, engine: 'defold', defoldProject }
    await post(url, { ...connected, revision: project.revision, defoldTarget: { ...defoldTarget, sha1: 'invalid' } }, 400)
    const linked = (await post(url, { ...connected, revision: project.revision, defoldTarget })).project
    const updatedProject = (await post(url, { ...connected, revision: linked.revision })).project
    assert.deepEqual(updatedProject.defoldTarget, defoldTarget)
    assert.deepEqual((await read(url)).project.defoldTarget, defoldTarget)
    const resources = await post(url + '/defold-resources', {})
    assert.deepEqual(resources.counts, { collection: 1 })
    assert.equal(resources.title, 'Existing Game')
    assert.equal(resources.physics, '3D')
    await post(preview, { destination: game }, 400)
    const different = await post(preview, { destination })
    assert.deepEqual(different.native.target, defoldTarget)
    assert.equal(different.native.compatibility, 'bob-not-run')
    assert.equal(different.folder, 'assets/asset-viewer')
    assert.deepEqual(different.entries.find(({ source }) => source.name === 'Pine.obj').formats, ['glb', 'gltf'])
    const cleared = (await post(url, { ...connected, revision: updatedProject.revision, defoldTarget: null })).project
    assert.equal(cleared.defoldTarget, undefined)
    assert.notEqual((await post(preview, { destination })).key, different.key)
    assert.equal(await readFile(defoldProject, 'utf8'), config)
  } finally {
    await app.close()
  }
})

test('a completed Unity import prepares a scoped Defold collection once and exports native prototypes', { timeout: 25_000 }, async t => {
  const root = await testDirectory(t)
  const destination = join(root, 'exports')
  await mkdir(destination)
  const mesh = model(true)
  const path = await writeUnityFixture(join(root, 'Ready.unitypackage'), [
    ...unityEntries('1'.repeat(32), 'Assets/Mascot.glb', mesh),
    ...unityEntries('2'.repeat(32), 'Assets/Tile.png', png),
    ...unityEntries('3'.repeat(32), 'Assets/Twin.glb', mesh),
  ])
  const original = await readFile(path)
  const app = await startServer(root, { ASSET_VIEWER_DEFOLD_BOB: '' })
  try {
    const post = async (route, data, status = 200) => {
      const response = await app.post(route, data)
      const result = await response.json()
      assert.equal(response.status, status, JSON.stringify(result))
      return result
    }
    const wait = async id => {
      const deadline = Date.now() + 15_000
      while (Date.now() < deadline) {
        const { job } = await (await app.request('/api/index/jobs/' + id)).json()
        if (job && !['pending', 'running'].includes(job.status)) {
          assert.equal(job.status, 'completed', job.error)
          return job
        }
        await setTimeout(60)
      }
      assert.fail('Import or index job did not complete.')
    }
    const { package: input } = await post('/api/index/packages/inspect', { path })
    const { job } = await post('/api/index/packages/import', { path, hash: input.hash, mode: 'engineless' }, 202)
    const completed = await wait(job.id)
    await wait(completed.result.scanJobId)
    const endpoint = '/api/index/jobs/' + job.id + '/prepare-defold'
    const prepared = await post(endpoint, {}, 201)
    assert.equal(prepared.project.engine, 'defold')
    assert.deepEqual(prepared.project.libraryIds, [completed.result.library.id])
    assert.equal(prepared.collections[0].count, 3)
    assert.equal((await post(endpoint, {})).collections[0].id, prepared.collections[0].id)
    const route = '/api/index/projects/' + prepared.project.id
    const query = '?collection=' + prepared.collections[0].id
    const plan = await post(route + '/handoff-plan' + query, { destination })
    assert.equal(plan.ready, 3, JSON.stringify(plan.entries))
    const publish = await post(route + '/handoff' + query, { destination, key: plan.key }, 201)
    assert.deepEqual(publish.native.objects.map(item => item.type).sort(), ['model', 'model', 'sprite'])
    const artifact = publish.entries.find(item => item.source.name === 'Mascot.glb')
    const avatar = publish.native.objects.find(item => item.sourceId === artifact.source.id)
    const twin = publish.native.objects.find(item => item.type === 'model' && item !== avatar)
    assert.equal(avatar.skinned, true)
    assert.equal(avatar.defaultAnimation, 'Mascot')
    const text = await readFile(join(publish.directory, avatar.component), 'utf8')
    assert.match(text, /model_skinned\.material/)
    assert.match(text, /asset\.animationset/)
    const shared = publish.native.files.filter(file => file.path.includes('/shared-textures/'))
    assert.deepEqual(shared.map(file => file.path), [publish.folder + '/shared-textures/' + digest(checker()) + '.png'])
    for (const model of [text, await readFile(join(publish.directory, twin.component), 'utf8')]) {
      assert.ok(model.includes('texture: "/' + shared[0].path + '"'))
    }
    for (const file of publish.native.files) assert.equal(digest(await readFile(join(publish.directory, file.path))), file.sha256)
    assert.deepEqual(await readFile(path), original)
    assert.deepEqual(await readFile(join(publish.directory, artifact.entry)), mesh)
    const game = join(root, 'game')
    await mkdir(game)
    const config = '[project]\ntitle = Editor import target\n'
    await writeFile(join(game, 'game.project'), config)
    const base = [cli, 'defold-install', publish.directory, '--json', '--asset', avatar.sourceId]
    const install = async (...options) => JSON.parse((await execute(process.execPath, [...base, ...options],
      { cwd: game, windowsHide: true })).stdout)
    const proposal = await install()
    assert.equal(proposal.assets.length, 1)
    assert.deepEqual(await readdir(game), ['game.project'])
    const installed = await install('--plan-key', proposal.key)
    assert.equal(installed.objects.length, 1)
    const prototype = await readFile(join(game, installed.objects[0]), 'utf8')
    assert.match(prototype, /"\/asset-viewer-import-[a-z0-9]+\/content\/assets\/asset-viewer\//i)
    assert.equal(await readFile(join(game, 'game.project'), 'utf8'), config)
    assert.deepEqual(await readFile(join(installed.directory, artifact.entry)), mesh)
    const client = new Client({ name: 'defold-project-fixture', version: '1.0.0' })
    const scope = { ASSET_VIEWER_DATA_DIR: join(root, 'data'), ASSET_VIEWER_MCP_DEFOLD_EXPORT: destination,
      ASSET_VIEWER_MCP_LIBRARIES: completed.result.library.id, ASSET_VIEWER_MCP_PROJECTS: prepared.project.id }
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, 'mcp'],
      env: { ...process.env, ...scope, ASSET_VIEWER_DEFOLD_BOB: '' }, stderr: 'pipe' }))
    try {
      const target = { id: prepared.project.id, collectionId: prepared.collections[0].id }
      const call = async (name, args) => {
        const result = await client.callTool({ name, arguments: args })
        assert.equal(result.isError, undefined, JSON.stringify(result.content))
        return JSON.parse(result.content[0].text)
      }
      const { key, ready } = await call('plan_defold_collection', target)
      assert.equal(ready, 3)
      const result = await call('export_defold_collection', { ...target, key })
      assert.equal(result.objects, 3)
      const manifest = JSON.parse(await readFile(join(result.directory, 'asset-viewer-handoff.json'), 'utf8'))
      assert.equal(manifest.project.id, prepared.project.id)
    } finally {
      await client.close()
    }
  } finally {
    await app.close()
  }
})
