import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { AssetIndex } from '../core/index/asset-index.mjs'
import { removeAutomationSchema, removePackageWatchSchema, removePackageOutputStorageSchema } from './fixtures/index-schema.mjs'
import { ProcessingWorker } from '../core/processing/processing-worker.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

test('scan deadlines follow disk activity while a stalled scan still times out', async t => {
  const directory = await testDirectory(t)
  const root = join(directory, 'library')
  await mkdir(root)
  await writeFile(join(root, 'model.obj'), 'scan fixture')
  const index = await AssetIndex.open(join(directory, 'data', 'index.sqlite'))
  const scan = index.scan.bind(index)
  let worker
  try {
    const library = await index.connect(root)
    const active = index.jobs.enqueue(library.id)
    index.scan = async (id, options) => {
      // Model a long file read before the first indexed-file count can advance.
      for (let chunk = 0; chunk < 4; chunk++) {
        await delay(325, undefined, { signal: options.signal })
        options.onActivity()
      }
      return scan(id, options)
    }
    worker = new ProcessingWorker(index, { timeoutMs: 1000, pollMs: 20 })
    const result = await worker.wait(active.id, AbortSignal.timeout(10_000))
    assert.equal(result.status, 'completed', result.error)
    assert.equal(result.result.assets, 1)

    index.scan = (_id, { signal }) => delay(5000, undefined, { signal })
    const stalled = index.jobs.enqueue(library.id)
    worker.wake()
    const failed = await worker.wait(stalled.id, AbortSignal.timeout(10_000))
    assert.equal(failed.status, 'failed')
    assert.match(failed.error, /Истекло время/)
    assert.equal(index.search().assets.length, 1)
  } finally {
    await worker?.stop()
    await index.close()
  }
})

test('queue migration retains assets, leases recover, and retries commit matching scan results', async t => {
  const directory = await testDirectory(t)
  const root = join(directory, 'library')
  const database = join(directory, 'data', 'index.sqlite')
  await mkdir(root)
  await writeFile(join(root, 'sample.obj'), 'first version')
  const initial = await AssetIndex.open(database)
  const { id } = await initial.connect(root)
  await initial.scan(id)
  const { assets: [asset] } = initial.search()
  initial.updateAsset(asset.id, { note: 'Keep this during migration' })
  await initial.close()
  const raw = new DatabaseSync(database)
  removeAutomationSchema(raw)
  removePackageOutputStorageSchema(raw)
  removePackageWatchSchema(raw)
  raw.exec(`
    DROP TABLE quality_profiles;
    DROP TABLE asset_dependencies;
    DROP TABLE asset_analysis;
    DROP INDEX watched_libraries;
    ALTER TABLE libraries DROP COLUMN watch_enabled;
    DROP TABLE processing_jobs;
    PRAGMA user_version = 1;
  `)
  const index = await AssetIndex.open(database)
  const other = await AssetIndex.open(database)
  let worker
  try {
    assert.equal(index.integrity().schemaVersion, 28)
    assert.equal(index.asset(asset.id).note, 'Keep this during migration')
    const queued = index.jobs.enqueue(id)
    assert.equal(other.jobs.enqueue(id).id, queued.id)
    assert.equal(index.jobs.cancel(queued.id).status, 'cancelled')
    assert.equal(other.jobs.retry(queued.id).status, 'pending')
    assert.equal(other.jobs.claim('lost-worker').attempts, 1)
    assert.equal(index.jobs.claim('second-worker'), null)
    raw.exec('UPDATE processing_jobs SET lease_until = 0')
    assert.equal(index.jobs.claim('second-worker'), null)
    assert.equal(index.jobs.get(queued.id).status, 'interrupted')
    assert.equal(other.jobs.retry(queued.id).status, 'pending')
    await writeFile(join(root, 'next.obj'), 'second asset')
    worker = new ProcessingWorker(index)
    const done = await worker.wait(queued.id, AbortSignal.timeout(5000))
    assert.equal(done.status, 'completed')
    assert.equal(done.attempts, 2)
    assert.equal(done.progress, 2)
    assert.equal(done.result.added, 1)
    assert.equal(other.search().assets.length, 2)
  } finally {
    await worker?.stop()
    await index.close()
    await other.close()
    raw.close()
  }
})

test('a queued job survives an application restart and can be read through HTTP', { timeout: 10000 }, async t => {
  const directory = await testDirectory(t)
  const root = join(directory, 'library')
  await mkdir(root)
  await writeFile(join(root, 'demo.glb'), 'pending scan')
  const index = await AssetIndex.open(join(directory, 'data', 'index.sqlite'))
  const { id } = await index.connect(root)
  const job = index.jobs.enqueue(id)
  const source = join(directory, 'parked.unitypackage')
  const parked = index.jobs.enqueueImport(source, 'a'.repeat(64), '', {}, queued => index.jobs.pauseImport(queued.id))
  const cancelled = index.jobs.enqueueImport(join(directory, 'discarded.unitypackage'), 'b'.repeat(64), '', {},
    queued => index.jobs.cancel(queued.id))
  await index.close()

  const server = await startServer(directory)
  try {
    let current
    const deadline = Date.now() + 5000
    do {
      await delay(50)
      const response = await server.request('/api/index/jobs/' + job.id)
      assert.equal(response.status, 200)
      ;({ job: current } = await response.json())
    } while (['pending', 'running'].includes(current.status) && Date.now() < deadline)
    assert.equal(current.status, 'completed')
    assert.equal(current.result.added, 1)
    assert.equal((await server.request('/api/index/jobs?limit=-1')).status, 400)
    const queue = async query => (await server.request('/api/index/queue?' + query)).json()
    const { jobs: [paused], nextOffset } = await queue('state=paused&type=package-import&limit=1')
    assert.equal(nextOffset, null)
    assert.equal(paused.id, parked.id)
    assert.equal(paused.packageName, 'parked.unitypackage')
    assert.equal(paused.status, 'paused')
    assert.ok(!JSON.stringify(paused).includes(directory))
    assert.deepEqual((await queue('state=active')).jobs, [])
    const first = await queue('state=finished&limit=1')
    assert.equal(first.nextOffset, 1)
    const second = await queue('state=finished&limit=1&offset=1')
    assert.equal(second.nextOffset, null)
    assert.deepEqual(new Set([first.jobs[0].id, second.jobs[0].id]), new Set([job.id, cancelled.id]))
    assert.ok(!Object.hasOwn(first.jobs[0], 'result'))
    assert.equal((await server.request('/api/index/queue?state=other')).status, 400)
    assert.equal((await server.request('/api/index/queue?limit=51')).status, 400)
    assert.equal((await server.post('/api/index/jobs/' + job.id + '/retry', {})).status, 409)
    const pending = await server.post('/api/index/libraries/' + id + '/jobs', {})
    assert.equal(pending.status, 202)
    assert.notEqual((await pending.json()).job.id, job.id)
  } finally {
    await server.close()
  }
})
