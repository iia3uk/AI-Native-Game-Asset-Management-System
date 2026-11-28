import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { encodePngScanlines } from '../core/files/png.mjs'
import { AssetIndex } from '../core/index/asset-index.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

const triangle = 'v 0 0 0\nv 0 1 0\nv 1 0 0\nf 1 2 3\n'
const names = page => page.assets.map(asset => asset.name)
const cli = fileURLToPath(new URL('../scripts/asset-viewer.mjs', import.meta.url))

test('catalog classifies offline, applies bilingual concepts and exact budgets, and keeps user metadata across a scan and migration', async t => {
  const root = await testDirectory(t)
  const data = join(root, 'data')
  const library = join(root, 'Library')
  const models = join(library, 'Models')
  const oldPath = join(models, 'StylizedPine02.obj')
  const source = '# Pine\n' + triangle
  await mkdir(models, { recursive: true })
  await Promise.all([
    writeFile(oldPath, source),
    writeFile(join(models, 'StylizedOak.obj'), triangle + 'v 0 -1 0\nf 1 3 4\n'),
    writeFile(join(models, 'Pine_Normal.png'), encodePngScanlines(4096, 4, Buffer.alloc((4096 * 3 + 1) * 4))),
    writeFile(join(library, 'FootStep.wav'), 'RIFF fixture'),
    writeFile(join(library, 'Patrol.anim'), 'fixture animation'),
    writeFile(join(library, 'WoodenSurface.mtl'), 'newmtl surface\n'),
    writeFile(join(library, 'UnverifiedPine.fbx'), 'fixture unknown geometry'),
  ])
  const database = join(data, 'index.sqlite')
  let index = await AssetIndex.open(database)
  const search = (q, options) => index.search({ q, mode: 'smart', ...options })
  let id, firstSeen
  try {
    const entry = await index.connect(library)
    await index.scan(entry.id)
    const pine = search('Найди стилизованные сосны до 1 треугольника').assets[0]
    assert.equal(pine.name, 'StylizedPine02.obj')
    id = pine.id
    firstSeen = pine.firstSeen
    assert.deepEqual(pine.classification.tags.map(({ id, source }) => [id, source]),
      [['stylized', 'name'], ['pine', 'name'], ['tree', 'name'], ['lowpoly', 'analysis']])
    assert.match(pine.classification.description.en, /1 tri\./)
    assert.deepEqual(pine.tags, [])
    assert.deepEqual(names(search('Please find low poly tree models up to 1 triangle')), ['StylizedPine02.obj'])
    assert.deepEqual(names(search('tree models under 2 triangles')), ['StylizedPine02.obj'])
    assert.equal(search('модели деревьев до 5 000 треугольников').assets.length, 2)
    assert.deepEqual(names(search('4K текстуры сосны')), ['Pine_Normal.png'])
    assert.deepEqual(names(search('2K текстуры сосны')), [])
    assert.deepEqual(names(search('карты нормалей сосны')), ['Pine_Normal.png'])
    assert.deepEqual(names(search('модели сосны')).sort(), ['StylizedPine02.obj', 'UnverifiedPine.fbx'])
    assert.deepEqual(names(search('аудио шагов')), ['FootStep.wav'])
    assert.deepEqual(names(search('animations')), ['Patrol.anim'])
    assert.deepEqual(names(search('материалы')), ['WoodenSurface.mtl'])
    assert.equal(search('деревья', { limit: 1 }).nextOffset, 1)
    assert.deepEqual(names(search('мне нужно')), [])
    assert.deepEqual(names(search('pine" OR "*')), [])
    assert.deepEqual(names(index.search({ q: 'StylizedPine02.obj' })), ['StylizedPine02.obj'])

    index.updateAsset(id, { tags: ['Святилище'], note: 'Keep my note' })
    assert.deepEqual(names(search('покажи святилище')), ['StylizedPine02.obj'])
    const moved = join(models, 'StylizedSpruce.obj')
    await rename(oldPath, moved)
    const refreshed = await index.scan(entry.id)
    assert.equal(refreshed.moved, 1)
    assert.equal(index.asset(id).path, 'Models/StylizedSpruce.obj')
    assert.equal(await readFile(moved, 'utf8'), source)
    assert.deepEqual(names(search('стилизованные сосны')), [])
    assert.deepEqual(names(search('покажи святилище')), ['StylizedSpruce.obj'])
    assert.equal(index.asset(id).note, 'Keep my note')
  } finally { await index.close() }

  // Reopen a v18 database with its original assets, metadata and technical reports.
  const legacy = new DatabaseSync(database)
  try { legacy.exec('DROP TABLE asset_intelligence_search; DROP TABLE asset_intelligence; PRAGMA user_version = 18') }
  finally { legacy.close() }
  index = await AssetIndex.open(database)
  try {
    const result = index.search({ q: 'Ели до 1 треугольника', mode: 'smart' }).assets[0]
    assert.deepEqual([result.id, result.firstSeen, result.tags, result.note], [id, firstSeen, ['Святилище'], 'Keep my note'])
    assert.equal(index.integrity().ok, true)
  } finally { await index.close() }

  const params = new URLSearchParams({ q: 'найди ель', mode: 'smart' })
  const server = await startServer(root)
  try {
    const response = await server.request('/api/index/search?' + params)
    assert.equal(response.status, 200)
    const page = await response.json()
    assert.deepEqual(names(page), ['StylizedSpruce.obj'])
    const invalid = await server.request('/api/index/search?mode=unknown')
    assert.equal(invalid.status, 400)
    const { stdout } = await promisify(execFile)(process.execPath, [cli, 'search', 'find spruce', '--smart', '--json'],
      { env: { ...process.env, ASSET_VIEWER_DATA_DIR: data }, windowsHide: true })
    assert.deepEqual(JSON.parse(stdout), page)
  } finally { await server.close() }
})
