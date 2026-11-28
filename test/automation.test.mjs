import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { AssetIndex } from '../core/index/asset-index.mjs'
import { ProcessingWorker } from '../core/processing/processing-worker.mjs'
import { encodePngScanlines } from '../core/files/png.mjs'
import { writeUnityFixture, unityEntries, fixtureModel } from './fixtures/unitypackage.mjs'
import { makePak, wavTone } from './fixtures/unreal-pak.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

const cli = fileURLToPath(new URL('../scripts/asset-viewer.mjs', import.meta.url))
const route = '/api/index/automation'
const texture = encodePngScanlines(2, 2, Buffer.alloc(14))

async function settled(read, accept, ms = 16_000) {
  const deadline = Date.now() + ms
  let value
  do {
    value = await read()
    if (accept(value)) return value
    await delay(100)
  } while (Date.now() < deadline)
  assert.fail('Automation did not reach its expected state: ' + JSON.stringify(value))
}

test('a change rule resumes after restart, imports a scoped package and prepares reports for its source and output', { timeout: 40_000 }, async t => {
  const directory = await testDirectory(t)
  const root = join(directory, 'incoming')
  await mkdir(root)
  const source = join(root, 'drop.unitypackage')
  await writeUnityFixture(source, unityEntries('1'.repeat(32), 'Assets/imported.png', texture))
  const original = await readFile(source)
  const unreal = makePak([{ path: 'Audio/automation-tone.wav', content: wavTone() }])
  const pak = join(root, 'Unreal.pak')
  await writeFile(pak, unreal)
  await Promise.all(['copy-a.obj', 'copy-b.obj'].map(name => writeFile(join(root, name), fixtureModel)))

  let app = await startServer(directory)
  const request = async path => {
    const response = await app.request(path)
    assert.equal(response.status, 200, await response.clone().text())
    return response.json()
  }
  try {
    const { library } = await (await app.post('/api/index/libraries', { path: root })).json()
    const status = () => request(route + '?library=' + library.id)
    const input = { libraryId: library.id, enabled: true, revision: 0,
      settings: { trigger: 'change', formats: ['unitypackage', 'unreal-pak'], previews: true, duplicates: true } }
    assert.equal((await app.post(route, input, { Origin: 'https://example.invalid' })).status, 403)
    assert.equal((await app.post(route, { ...input, settings: { formats: ['anything'] } })).status, 400)
    const configured = await app.post(route, input)
    assert.equal(configured.status, 200, await configured.clone().text())
    const { runs: [initial] } = await configured.json()
    assert.equal(initial.phase, 'scan')
    assert.equal((await app.post(route, input)).status, 409)
    await app.close()
    app = await startServer(directory)

    const ready = await settled(() => request(route + '/' + initial.id), result => result.run.finishedAt, 22_000)
    assert.equal(ready.run.phase, 'complete', JSON.stringify(ready))
    assert.ok(ready.run.report.duplicates.bytes >= 1)
    assert.equal(ready.run.report.duplicates.geometry, 1)
    assert.ok(ready.run.report.duplicates.visual >= 1)
    assert.ok(ready.run.report.previews.eligible >= 3)
    assert.equal(ready.run.report.previews.indexed, ready.run.report.previews.eligible)
    assert.equal(ready.run.report.libraries, 3)
    const { jobs } = await request(route + '/' + initial.id + '/jobs')
    assert.deepEqual(jobs.filter(job => job.type === 'package-import').map(job => job.format).sort(), ['unitypackage', 'unreal-pak'])
    assert.equal(jobs.filter(job => job.type === 'thumbnail').length, ready.run.report.previews.indexed)
    assert.ok(jobs.every(job => job.status === 'completed'))
    const { assets: [imported] } = await request('/api/index/search?q=imported.png')
    assert.equal(imported.classification.type, 'texture')
    assert.notEqual(imported.libraryId, library.id)
    const { assets: [audio] } = await request('/api/index/search?q=automation-tone.wav')
    assert.equal(audio.classification.type, 'audio')
    assert.deepEqual(await readFile(pak), unreal)
    assert.deepEqual(await readFile(source), original)
    const forbidden = await app.post(route, { ...input, revision: 0, libraryId: imported.libraryId })
    assert.equal(forbidden.status, 400)
    const cliStatus = await promisify(execFile)(process.execPath, [cli, 'automation-status', library.id, '--json'],
      { windowsHide: true, env: { ...process.env, ASSET_VIEWER_DATA_DIR: join(directory, 'data') } })
    assert.equal(JSON.parse(cliStatus.stdout).runs[0].id, initial.id)

    await writeFile(join(root, 'new-during-watch.obj'), '# new file\n' + fixtureModel)
    const next = await settled(status, result => result.runs[0]?.trigger === 'change' && result.runs[0]?.finishedAt)
    assert.equal(next.runs[0].phase, 'complete')
    assert.equal(next.runs[0].report.scan.added, 1)
    assert.equal(next.runs[0].report.jobs.some(job => job.type === 'package-import'), false)
    assert.deepEqual(await readFile(source), original)
  } finally {
    await app.close()
  }
})

test('a persisted interval coalesces downtime and an explicit retry keeps the same job identity', async t => {
  const directory = await testDirectory(t)
  const root = join(directory, 'library')
  const database = join(directory, 'data', 'index.sqlite')
  await mkdir(root)
  await writeFile(join(root, 'bad.obj'), 'no mesh')
  let index = await AssetIndex.open(database)
  const { id } = await index.connect(root)
  const unrelated = await index.connect(directory)
  const unrelatedJob = index.jobs.enqueue(unrelated.id, { priority: 10 })
  const time = Date.now()
  const options = { enabled: true, revision: 0,
    settings: { trigger: 'interval', intervalMinutes: 1, previews: true, kind: 'model' } }
  const { runs: [initial] } = index.automations.save(id, options, [], time)
  index.automations.tick([], time)
  const jobId = index.automations.get(initial.id).scanJobId
  await index.close()

  index = await AssetIndex.open(database)
  const raw = new DatabaseSync(database)
  let scanWorker
  try {
    assert.equal(index.automations.get(initial.id).scanJobId, jobId)
    assert.equal(index.jobs.claim('lost-process', 'scan', jobId).id, jobId)
    raw.prepare('UPDATE processing_jobs SET lease_until = 0 WHERE id = ?').run(jobId)
    assert.equal(index.jobs.claim('reconcile', 'scan', jobId), null)
    const competing = index.jobs.enqueue(id)
    index.automations.tick([], time)
    assert.equal(index.automations.get(initial.id).phase, 'scan')
    assert.equal(index.jobs.get(jobId).status, 'interrupted')
    const reconciler = new ProcessingWorker(index, { targetId: competing.id, pollMs: 10 })
    try {
      const resolved = await reconciler.wait(competing.id, AbortSignal.timeout(5000))
      assert.equal(resolved.status, 'completed', resolved.error)
    } finally {
      await reconciler.stop()
    }
    scanWorker = new ProcessingWorker(index, { automationRunId: initial.id, pollMs: 10 })
    const clock = time + 3 * 60_000
    const run = async runId => settled(() => {
      index.automations.tick([], clock)
      return index.automations.get(runId)
    }, value => value.phase === 'preview' && index.jobs.list({ type: 'thumbnail' }).some(job => job.status === 'pending'))
    await run(initial.id)
    assert.equal(index.jobs.get(jobId).attempts, 2)
    assert.equal(index.jobs.get(jobId).automation, true)
    assert.equal(index.jobs.get(unrelatedJob.id).status, 'pending')
    const preview = index.jobs.claim('fixture-thumb', 'thumbnail')
    index.jobs.finish(preview.id, 'fixture-thumb', { status: 'failed', progress: 0, error: 'Fixture rendering failed.' })
    for (let step = 0; step < 4; step++) index.automations.tick([], time)
    assert.equal(index.automations.get(initial.id).phase, 'partial')
    index.automations.retry(initial.id, time)
    assert.equal(index.jobs.claim('fixture-retry', 'thumbnail').id, preview.id)
    index.jobs.finish(preview.id, 'fixture-retry', { status: 'failed', progress: 0, error: 'Fixture rendering failed again.' })
    for (let step = 0; step < 4; step++) index.automations.tick([], time)
    assert.equal(index.automations.get(initial.id).phase, 'partial')
    assert.equal(index.jobs.get(preview.id).attempts, 2)

    index.automations.tick([], clock)
    const { nextAt, runs: [scheduled, previous, ...others] } = index.automations.status(id)
    assert.equal(scheduled.trigger, 'interval')
    assert.equal(previous.id, initial.id)
    assert.deepEqual(others, [])
    assert.equal(Date.parse(nextAt), clock + 60_000)
    assert.equal(index.automations.cancel(scheduled.id, clock).phase, 'cancelled')
    index.automations.tick([], clock)
    assert.equal(index.automations.status(id).runs.length, 2)
  } finally {
    raw.close()
    await scanWorker?.stop()
    await index.close()
  }
})
