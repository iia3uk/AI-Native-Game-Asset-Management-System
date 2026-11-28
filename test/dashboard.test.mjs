import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { AssetIndex } from '../core/index/asset-index.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

const endpoint = '/api/index/overview'
const model = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'

test('the overview counts all connected libraries and provides bounded, consistent job and workflow links', async t => {
  const directory = await testDirectory(t)
  const index = await AssetIndex.open(join(directory, 'data', 'index.sqlite'))
  let paused, failed, run, library
  try {
    assert.deepEqual(index.overview().counts, { libraries: 0, assets: 0, models: 0, images: 0, bytes: 0 })
    for (let i = 0; i < 8; i++) {
      const folder = join(directory, 'collection-' + i)
      await mkdir(folder)
      await writeFile(join(folder, 'fixture.obj'), model)
      library = await index.connect(folder)
      await index.scan(library.id)
      if (i === 0) index.disconnect(library.id)
    }
    const pending = index.jobs.enqueue(library.id)
    assert.equal(index.jobs.claim('dashboard-test', 'scan', pending.id).id, pending.id)
    failed = index.jobs.finish(pending.id, 'dashboard-test', { status: 'failed', progress: 0, error: 'Synthetic index error' })
    paused = index.jobs.enqueueImport(join(directory, 'test.unitypackage'), 'a'.repeat(64), '', {},
      job => index.jobs.pauseImport(job.id))
    const queued = index.jobs.enqueue(library.id)
    const now = Date.now()
    const rules = index.automations.save(library.id, { enabled: true, revision: 0, settings: {
      trigger: 'interval', intervalMinutes: 60, previews: false,
    } }, [], now)
    run = rules.runs[0]

    const overview = index.overview()
    assert.deepEqual(overview.counts, { libraries: 7, assets: 7, models: 7, images: 0, bytes: 7 * Buffer.byteLength(model) })
    assert.equal(overview.libraries.length, 6)
    assert.ok(overview.libraries.every(item => !Object.hasOwn(item, 'root') && item.name !== 'collection-0'))
    assert.deepEqual([overview.jobs.active, overview.jobs.paused, overview.jobs.failed], [1, 1, 1])
    assert.equal(overview.jobs.recent[0].id, queued.id)
    assert.equal(overview.automation.nextAt, now + 60 * 60_000)
    assert.equal(overview.automation.active, 1)
    assert.deepEqual(overview.automation.recent[0].id, run.id)
    assert.equal(overview.automation.recent[0].libraryId, library.id)
    index.jobs.cancel(queued.id)
    index.automations.cancel(run.id)
  } finally {
    await index.close()
  }
  const server = await startServer(directory)
  try {
    const response = await server.request(endpoint)
    assert.equal(response.status, 200)
    const overview = await response.json()
    assert.equal(overview.jobs.recent.some(job => job.id === paused.id && job.status === 'paused'), true)
    assert.equal(overview.automation.recent[0].phase, 'cancelled')
    assert.equal(overview.automation.recent[0].id, run.id)
    const page = await (await server.request('/api/index/queue?job=' + failed.id)).json()
    assert.deepEqual(page.jobs.map(job => [job.id, job.status, job.error]),
      [[failed.id, 'failed', 'Synthetic index error']])
    assert.equal(page.nextOffset, null)
    assert.equal((await server.request('/api/index/queue?job=invalid')).status, 400)
  } finally {
    await server.close()
  }
})
