import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { sourceArtPackage, sourceArtPng } from './fixtures/unreal-source-texture.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

test('a watched Unreal folder imports once as a group and observes sidecar changes', { timeout: 45_000 }, async t => {
  const root = await testDirectory(t)
  const incoming = join(root, 'incoming')
  const content = join(incoming, 'Selected', 'Content')
  const sibling = join(incoming, 'Selected-other')
  const destination = join(root, 'handoff')
  await Promise.all([content, sibling, destination].map(path => mkdir(path, { recursive: true })))
  const texture = sourceArtPackage(sourceArtPng(), { earlyTexture: true, compressed: true })
  const primary = join(content, 'Color.uasset')
  const companion = join(content, 'Color.uexp')
  await writeFile(join(sibling, 'Foreign.uasset'), texture)
  const environment = { ASSET_VIEWER_DEFOLD_BOB: '', ASSET_VIEWER_DEFOLD_BOBS: '' }
  let server = await startServer(root, environment)
  const route = '/api/index/automation'
  async function request(path, input) {
    const response = input === undefined ? await server.request(path) : await server.post(path, input)
    assert.ok(response.ok, await response.clone().text())
    return response.json()
  }
  try {
    const { library } = await request('/api/index/libraries', { path: incoming })
    const status = () => request(route + '?library=' + library.id)
    async function finished(excluding = new Set()) {
      const deadline = Date.now() + 12_000
      let state
      do {
        state = await status()
        const run = state.runs.find(run => run.finishedAt && !excluding.has(run.id))
        if (run) return run
        await delay(100)
      } while (Date.now() < deadline)
      assert.fail('No new completed automation run: ' + JSON.stringify(state))
    }
    async function imports(runId) {
      return (await request(route + '/' + runId + '/jobs')).jobs.filter(job => job.type === 'package-import')
    }
    const rule = { libraryId: library.id, revision: 0, enabled: true, defoldDestination: destination,
      settings: { trigger: 'change', formats: ['unreal-content'], packageFolder: 'Selected/Content', maxPackageMiB: 1,
        exportFormats: 'glb', previews: false, duplicates: false } }
    await request(route, rule)
    const empty = await finished()
    assert.equal(empty.report.scan.unrealContentUnavailable, 1)
    assert.deepEqual(await imports(empty.id), [])
    const observed = new Set([empty.id])
    await Promise.all([writeFile(primary, texture), writeFile(companion, 'original companion')])
    const first = await finished(observed)
    assert.equal(first.phase, 'complete', JSON.stringify(first))
    observed.add(first.id)
    const jobs = await imports(first.id)
    assert.deepEqual(jobs.map(job => [job.source, job.format]), [['Selected/Content', 'unreal-content']])
    const [delivery] = first.report.defold.projects[0].exports
    const handoff = JSON.parse(await readFile(join(delivery.directory, 'asset-viewer-handoff.json'), 'utf8'))
    assert.deepEqual(handoff.entries.filter(entry => entry.entry).map(entry => entry.source.name), ['Color.png'])
    const firstJob = (await request('/api/index/jobs/' + jobs[0].id)).job
    const sourceManifest = JSON.parse(await readFile(join(firstJob.result.directory, 'manifest.json'), 'utf8'))
    assert.deepEqual(sourceManifest.assets.map(asset => asset.sourcePath).sort(), ['Color.uasset', 'Color.uexp'])
    await server.close()
    server = await startServer(root, environment)

    await writeFile(companion, 'updated companion')
    const second = await finished(observed)
    assert.equal(second.phase, 'complete')
    observed.add(second.id)
    assert.equal(second.report.scan.packageSourcesChanged, 1)
    const revised = await imports(second.id)
    assert.equal(revised.length, 1)
    const secondJob = (await request('/api/index/jobs/' + revised[0].id)).job
    assert.notEqual(secondJob.sourceKey, firstJob.sourceKey)
    assert.deepEqual(await readFile(join(secondJob.result.directory, 'Source/Content/Color.uexp')), Buffer.from('updated companion'))

    await writeFile(companion, Buffer.alloc(1024 ** 2 + 1, 42))
    const oversized = await finished(observed)
    assert.equal(oversized.report.scan.packageSourcesChanged, 1)
    assert.deepEqual(await imports(oversized.id), [])
    assert.equal((await readdir(destination)).length, 2)
    assert.deepEqual(await readFile(primary), texture)
    assert.deepEqual(await readFile(join(sibling, 'Foreign.uasset')), texture)
  } finally {
    await server.close()
  }
})
