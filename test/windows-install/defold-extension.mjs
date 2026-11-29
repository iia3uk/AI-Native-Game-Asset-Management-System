import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { installedEnvironment } from './renderer.mjs'

const execute = promisify(execFile)

export async function verifyInstalledDefoldExtension(executable, root, profile, deliveries, assetId) {
  const env = installedEnvironment(root, profile)
  const game = join(root, 'Defold Editor test')
  const project = join(game, 'game.project')
  const config = '[project]\ntitle = Asset Viewer editor test\n'
  await mkdir(game)
  await writeFile(project, config, { flag: 'wx' })
  await access(join(dirname(executable), 'resources', 'app.asar.unpacked', 'integrations', 'defold', 'asset_viewer.editor_script'))
  async function request(operation, value) {
    const args = ['--defold-editor', operation]
    if (value !== undefined) args.push(encodeURIComponent(typeof value === 'string' ? value : JSON.stringify(value)))
    const { stdout } = await execute(executable, args, { cwd: game, env, windowsHide: true, timeout: 45_000 })
    return JSON.parse(stdout)
  }
  async function call(operation, value) {
    const response = await request(operation, value)
    assert.ok(response.ok, response.error)
    return response.result
  }
  const search = await call('search', 'стилизованные сосны до 1 треугольника')
  assert.equal(search.assets[0]?.id, assetId)
  const group = await call('related', assetId)
  assert.equal(group.asset.id, assetId)
  assert.deepEqual(await call('open'), { opened: true })
  assert.equal((await request('scan', root)).ok, false)
  const manifests = await Promise.all(deliveries.map(async delivery =>
    JSON.parse(await readFile(join(delivery.directory, 'asset-viewer-handoff.json'), 'utf8'))))
  const model = manifests.flatMap(manifest => manifest.entries)
    .find(entry => entry.entry && entry.source.ext === 'glb')
  assert.ok(model, 'The UnityFS fixture should supply an indexed GLB derivative.')
  const direct = { asset: model.source.id, project, editorVersion: '1.14.0' }
  const initial = await readdir(game)
  assert.equal((await request('import-asset', { ...direct, asset: assetId })).ok, false)
  const indexedPlan = await call('import-asset', direct)
  assert.equal(indexedPlan.assets[0].id, model.source.id)
  assert.equal(indexedPlan.compatibility, 'bob-not-run')
  assert.deepEqual(await readdir(game), initial)
  assert.equal((await request('import-asset', { ...direct, key: 'b'.repeat(64) })).ok, false)
  assert.deepEqual(await readdir(game), initial)
  const indexed = await call('import-asset', { ...direct, key: indexedPlan.key })
  assert.equal(indexed.objects.length, 1)
  assert.match(await readFile(join(game, indexed.objects[0]), 'utf8'), /component: ".*\.model"/)
  const { collections } = await call('collections', '0')
  const saved = collections.find(collection => collection.id === manifests[0].collection.id)
  assert.ok(saved)
  const collectionInput = { projectId: saved.projectId, collectionId: saved.id, project, editorVersion: '1.14.0' }
  const beforeCollection = await readdir(game)
  const collectionPlan = await call('import-collection', collectionInput)
  assert.equal(collectionPlan.assets.length, manifests[0].entries.filter(entry => entry.entry).length)
  assert.equal((await request('import-collection', { ...collectionInput, key: 'b'.repeat(64) })).ok, false)
  assert.deepEqual(await readdir(game), beforeCollection)
  const savedImport = await call('import-collection', { ...collectionInput, key: collectionPlan.key })
  assert.match(await readFile(join(game, savedImport.collection), 'utf8'), /prototype: ".*\.go"/)
  for (const [index, delivery] of deliveries.entries()) {
    const input = { folder: delivery.directory, project, editorVersion: '1.14.0' }
    const before = await readdir(game)
    const selection = await call('import', input)
    if (index === 0) input.asset = selection.assets[0].id
    const plan = index === 0 ? await call('import', input) : selection
    const stale = await request('import', { ...input, key: 'b'.repeat(64) })
    assert.equal(stale.ok, false)
    assert.deepEqual(await readdir(game), before)
    const result = await call('import', { ...input, key: plan.key })
    assert.equal(result.objects.length, plan.assets.length)
    const collection = await readFile(join(game, result.collection), 'utf8')
    assert.match(collection, /prototype: ".*\.go"/)
  }
  assert.equal(await readFile(project, 'utf8'), config)
  console.log('Installed Defold commands: offline search, metadata, library launch and confirmed asset and collection imports.')
}
