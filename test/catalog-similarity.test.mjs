import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { encodePngScanlines } from '../core/files/png.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

const original = 'v 0 0 0\nv 2 0 0\nv 0 1 0\nv 0 0 1\nf 1 2 3\nf 1 3 4\n'
const equivalent = '# moved scale, reordered faces and vertices\nv 3 4 5\nv 3 4 7\nv 7 4 5\nv 3 6 5\nf 2 4 1\nf 4 3 1\n'
const distinct = 'v 0 0 0\nv 2 0 0\nv 0 3 0\nv 0 0 1\nf 1 2 3\nf 1 3 4\n'
const cli = fileURLToPath(new URL('../scripts/asset-viewer.mjs', import.meta.url))
const png = (color, size = 8) => {
  const stride = size * 3 + 1
  const rows = Buffer.alloc(stride * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) rows.set(color, y * stride + x * 3 + 1)
  return encodePngScanlines(size, size, rows)
}

test('duplicate groups and similarity use durable preview jobs, verify geometry, and invalidate edited sources', async t => {
  const directory = await testDirectory(t)
  const root = join(directory, 'library')
  const other = join(directory, 'other')
  await Promise.all([mkdir(root), mkdir(other)])
  await Promise.all([
    writeFile(join(root, 'seed.obj'), original),
    writeFile(join(root, 'clone.obj'), original),
    writeFile(join(root, 'export.obj'), equivalent),
    writeFile(join(root, 'different.obj'), distinct),
    writeFile(join(root, 'red.png'), png([230, 20, 20])),
    writeFile(join(root, 'red-resized.png'), png([230, 20, 20], 16)),
    writeFile(join(root, 'red-near.png'), png([215, 31, 31])),
    writeFile(join(root, 'blue.png'), png([15, 10, 220])),
    writeFile(join(other, 'private.obj'), equivalent),
  ])

  const app = await startServer(directory)
  try {
    const connect = async path => (await (await app.post('/api/index/libraries', { path })).json()).library
    const local = await connect(root)
    const second = await connect(other)
    const scan = id => app.post('/api/index/libraries/' + id + '/scan', {})
    assert.equal((await scan(local.id)).status, 200)
    assert.equal((await scan(second.id)).status, 200)
    const asset = async name => (await (await app.request('/api/index/search?q=' + encodeURIComponent(name))).json())
      .assets.find(file => file.name === name)
    const model = await asset('seed.obj')
    const texture = await asset('red.png')
    const route = '/api/index/similarity'
    const check = async (path, result = 200) => {
      const response = await app.request(path)
      assert.equal(response.status, result, await response.clone().text())
      return response.json()
    }
    const groups = mode => check(route + '/groups?mode=' + mode + '&library=' + local.id)
    const similar = record => check('/api/index/assets/' + record.id + '/similar?library=' + local.id)
    assert.equal((await similar(model)).status, 'unindexed')
    assert.equal((await groups('bytes')).groups[0].count, 2)
    assert.deepEqual((await groups('geometry')).groups, [])
    assert.equal((await app.post(route + '/build', { libraryId: local.id }, { Origin: 'http://example.invalid' })).status, 403)
    assert.equal((await app.post(route + '/build', { libraryId: local.id, limit: 65 })).status, 400)

    const first = await (await app.post(route + '/build', { libraryId: local.id, limit: 3 })).json()
    const secondBatch = await (await app.post(route + '/build', { libraryId: local.id, after: first.nextCursor })).json()
    assert.deepEqual([first.queued, secondBatch.queued, secondBatch.nextCursor], [3, 5, null])
    const duplicateBatch = await (await app.post(route + '/build', { libraryId: local.id })).json()
    assert.equal(duplicateBatch.queued, 0)
    const deadline = Date.now() + 15_000
    let state
    do {
      state = await check(route + '?library=' + local.id)
      if (state.active) await delay(100)
    } while (state.active && Date.now() < deadline)
    assert.deepEqual(state, { total: 8, indexed: 8, active: 0 })
    assert.deepEqual(await check(route + '?library=' + second.id), { total: 1, indexed: 0, active: 0 })

    const { groups: [geometry] } = await groups('geometry')
    assert.equal(geometry.count, 3)
    const members = await check(route + '/members?' + new URLSearchParams({
      mode: 'geometry', library: local.id, kind: geometry.kind, key: geometry.key, limit: 2,
    }))
    assert.deepEqual(members.assets.map(item => item.name), ['clone.obj', 'export.obj'])
    assert.equal(members.nextOffset, 2)
    const sameGeometry = (await similar(model)).matches.filter(item => item.sameGeometry)
    assert.deepEqual(sameGeometry.map(item => item.name).sort(), ['clone.obj', 'export.obj'])
    assert.ok((await groups('visual')).groups.some(group => group.kind === 'image' && group.count === 2))
    const lookalikes = (await similar(texture)).matches
    assert.deepEqual(lookalikes.map(item => item.name), ['red-resized.png', 'red-near.png'])
    assert.deepEqual(lookalikes.map(item => item.samePreview), [true, false])
    assert.ok(lookalikes.every(item => !Object.hasOwn(item, 'root')))
    const { stdout } = await promisify(execFile)(process.execPath,
      [cli, 'similar', texture.id, '--library', local.id, '--json'],
      { env: { ...process.env, ASSET_VIEWER_DATA_DIR: join(directory, 'data') }, windowsHide: true })
    assert.deepEqual(JSON.parse(stdout).matches, lookalikes)

    await app.post('/api/index/thumbnail-cache/clear', {})
    assert.equal((await similar(texture)).status, 'ready')
    await writeFile(join(root, 'seed.obj'), distinct)
    assert.equal((await similar(model)).status, 'stale')
    assert.equal((await scan(local.id)).status, 200)
    assert.equal((await similar(model)).status, 'unindexed')
    assert.equal((await groups('geometry')).groups[0].count, 2)
    assert.equal(await readFile(join(root, 'export.obj'), 'utf8'), equivalent)
    const beforeMove = await asset('export.obj')
    await rename(join(root, 'export.obj'), join(root, 'moved.obj'))
    assert.equal((await scan(local.id)).status, 200)
    assert.equal((await asset('moved.obj')).id, beforeMove.id)
    assert.equal((await similar(beforeMove)).status, 'unindexed')
    assert.ok((await (await app.post(route + '/build', { libraryId: local.id })).json()).queued >= 1)
    const movedDeadline = Date.now() + 8000
    do {
      state = await check(route + '?library=' + local.id)
      if (state.active) await delay(100)
    } while (state.active && Date.now() < movedDeadline)
    assert.equal((await similar(beforeMove)).status, 'ready')
  } finally {
    await app.close()
  }
})
