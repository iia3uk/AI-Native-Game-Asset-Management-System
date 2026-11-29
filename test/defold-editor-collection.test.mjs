import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { AssetIndex } from '../core/index/asset-index.mjs'
import { checker, model } from '../examples/defold-demo/media.mjs'
import { testDirectory } from './server-fixture.mjs'

const cli = fileURLToPath(new URL('../scripts/asset-viewer.mjs', import.meta.url))
const run = promisify(execFile)

test('direct Defold collection import enforces scope, budget and folder protection', async t => {
  const root = await testDirectory(t)
  const game = join(root, 'game')
  const media = join(root, 'media')
  const other = join(root, 'other')
  const data = join(root, 'data')
  await Promise.all([game, media, other, data].map(path => mkdir(path)))
  const config = '[project]\ntitle = Test Game\n'
  const target = join(game, 'game.project')
  const protectedTarget = join(media, 'game.project')
  await Promise.all([
    writeFile(target, config), writeFile(protectedTarget, config),
    writeFile(join(media, 'Detail.glb'), model(false)),
    writeFile(join(media, 'Sprite.png'), checker()), writeFile(join(other, 'Outside.png'), checker()),
  ])
  const index = await AssetIndex.open(join(data, 'index.sqlite'))
  let project, collection, sprite, detail
  try {
    const library = await index.connect(media)
    const outside = await index.connect(other)
    await index.scan(library.id)
    await index.scan(outside.id)
    const { assets } = index.search({ libraryId: library.id })
    sprite = assets.find(asset => asset.name === 'Sprite.png')
    detail = assets.find(asset => asset.name === 'Detail.glb')
    const hidden = index.search({ libraryId: outside.id }).assets[0]
    const settings = { name: 'Game', engine: 'defold', limits: { maxTriangles: 1 } }
    project = index.projects.save(settings)
    collection = index.projects.collections(project.id)[0]
    const excluded = index.projects.createCollection(project.id, 'Other library only')
    index.projects.updateMembers(project.id, collection.id, { action: 'add', assetIds: [sprite.id, detail.id, hidden.id] })
    index.projects.updateMembers(project.id, excluded.id, { action: 'add', assetIds: [hidden.id] })
    index.projects.save({ ...settings, revision: project.revision, libraryIds: [library.id] }, project.id)
    for (const engine of ['unity', 'defold']) {
      const different = index.projects.save({ name: engine, engine })
      const stash = index.projects.collections(different.id)[0]
      index.projects.updateMembers(different.id, stash.id, { action: 'add', assetIds: [sprite.id] })
      if (engine === 'defold') index.projects.save({ name: engine, engine, archived: true,
        revision: different.revision }, different.id)
    }
  } finally {
    await index.close()
  }
  const env = { ...process.env, ASSET_VIEWER_DATA_DIR: data, ASSET_VIEWER_DEFOLD_BOB: '', ASSET_VIEWER_DEFOLD_BOBS: '' }
  const query = async (...args) => JSON.parse((await run(process.execPath, [cli, ...args, '--json'], { env })).stdout)
  assert.deepEqual((await query('defold-collections')).collections.map(row => row.id), [collection.id])
  const command = ['defold-import-collection', project.id, collection.id]
  await assert.rejects(query(...command, protectedTarget), /вне подключённых библиотек/)
  const plan = await query(...command, target)
  assert.deepEqual(plan.assets.map(row => row.id), [sprite.id])
  assert.deepEqual(plan.skipped.map(entry => [entry.source.id, entry.issue]), [[detail.id, 'budget-fail']])
  assert.deepEqual(await readdir(game), ['game.project'])
  const installed = await query(...command, target, '--plan-key', plan.key)
  assert.equal(installed.compatibility, 'bob-not-run')
  assert.equal(installed.objects.length, 1)
  assert.match(await readFile(join(game, installed.objects[0]), 'utf8'), /component: ".*\.sprite"/)
  assert.equal(await readFile(target, 'utf8'), config)
})
