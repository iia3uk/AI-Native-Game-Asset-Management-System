import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { visionCatalog, savedPreviewReport } from '../core/catalog/vision/catalog.mjs'
import { visionProvider } from '../core/catalog/vision/provider.mjs'
import { AssetIndex } from '../core/index/asset-index.mjs'
import { ThumbnailCache } from '../core/thumbnails/thumbnail-cache.mjs'
import { assetThumbnail } from '../core/thumbnails/thumbnail-service.mjs'
import { fixtureTexture } from './fixtures/unitypackage.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

const obj = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'
const report = { summary: 'A scarlet triangular piece', tags: ['Triangle'], suggestions: ['Use as a pennant'] }

test('vision sends only a current verified thumbnail on request and saves a scoped readable report', { timeout: 30000 }, async t => {
  const directory = await testDirectory(t)
  const root = join(directory, 'library')
  const source = join(root, 'private-name.obj')
  const database = join(directory, 'data', 'index.sqlite')
  const cache = new ThumbnailCache(join(directory, 'data', 'cache', 'thumbnails'))
  await mkdir(root)
  await writeFile(source, obj)
  const calls = []
  let answer = () => JSON.stringify(report)
  const provider = createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const body = Buffer.concat(chunks).toString('utf8')
    calls.push({ url: request.url, auth: request.headers.authorization, body })
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ choices: [{ message: { content: await answer() } }] }))
  }).listen(0, '127.0.0.1')
  await once(provider, 'listening')
  t.after(() => {
    provider.closeAllConnections()
    provider.close()
  })
  const server = await startServer(directory, {
    ASSET_VIEWER_VISION_URL: 'http://127.0.0.1:' + provider.address().port + '/v1/',
    ASSET_VIEWER_VISION_MODEL: 'synthetic-vision',
    ASSET_VIEWER_VISION_API_KEY: 'test-key',
  })
  try {
    const { library } = await (await server.post('/api/index/libraries', { path: root })).json()
    const scan = () => server.post('/api/index/libraries/' + library.id + '/scan', {})
    assert.equal((await scan()).status, 200)
    const { assets: [asset] } = await (await server.request('/api/index/search')).json()
    const route = '/api/index/assets/' + asset.id
    const vision = route + '/vision'
    const projects = '/api/index/projects'
    const projectInput = { name: 'Cabin level', engine: 'defold', libraryIds: [library.id] }
    const { project } = await (await server.post(projects, projectInput)).json()
    const other = join(directory, 'other')
    await mkdir(other)
    const { library: otherLibrary } = await (await server.post('/api/index/libraries', { path: other })).json()
    const { project: restricted } = await (await server.post(projects, {
      ...projectInput, name: 'Other level', libraryIds: [otherLibrary.id],
    })).json()
    const assistant = (language, selected = project) => server.request('/api/index/assistant/visual-report?' +
      new URLSearchParams({ asset: asset.id, language,
        ...(selected && { project: selected.id, revision: selected.revision }) }))
    assert.deepEqual(await (await assistant('ru')).json(), { status: 'missing', language: 'ru', report: null })
    assert.equal((await assistant('ru', restricted)).status, 404)
    const shortlist = async (brief, useVisualReports = true, selected = project) => {
      const response = await server.post('/api/index/assistant', { brief, useVisualReports, projectId: selected.id })
      assert.equal(response.status, 200, await response.clone().text())
      const plan = await response.json()
      return plan.groups[0].assets
    }
    assert.deepEqual(await shortlist('scarlet models'), [])
    const inspect = async (language = 'en') => (await server.request(vision + '?language=' + language)).json()
    const status = await inspect()
    assert.equal(status.provider.state, 'ready')
    assert.equal(status.preview, 'missing')
    assert.equal(status.report, null)
    assert.doesNotMatch(JSON.stringify(status), /test-key/)
    assert.equal((await server.post(vision, { language: 'en' })).status, 409)
    assert.equal((await server.post(vision, { language: 'en' }, { Origin: 'http://example.invalid' })).status, 403)
    assert.equal(calls.length, 0)

    async function prepare() {
      const queued = await server.post(route + '/thumbnail?verified=1', {})
      assert.equal(queued.status, 202)
      const { job } = await queued.json()
      const deadline = Date.now() + 5000
      do {
        const result = await inspect()
        if (result.preview === 'available') return
        if (!['pending', 'running'].includes(result.preview)) {
          const current = await (await server.request('/api/index/jobs/' + job.id)).json()
          assert.fail(JSON.stringify({ job: current.job, result }))
        }
        await delay(50)
      } while (Date.now() < deadline)
      assert.fail('Verified thumbnail was not published')
    }
    await prepare()
    const thumbnail = await (await server.request(route + '/thumbnail?verified=1')).json()
    const original = Buffer.from(await (await server.request(thumbnail.url)).arrayBuffer())
    const key = new URL(thumbnail.url, server.origin).searchParams.get('v')
    const cachePath = join(cache.directory, key + '.png')

    const legacy = new DatabaseSync(database)
    try {
      legacy.prepare('UPDATE asset_similarity SET image_sha256 = NULL WHERE asset_id = ?').run(asset.id)
    } finally {
      legacy.close()
    }
    assert.equal((await inspect()).preview, 'missing')
    await prepare()
    await writeFile(cachePath, Buffer.concat([original, Buffer.from('substituted data')]))
    assert.equal((await inspect()).preview, 'missing')
    assert.equal((await server.post(vision, { language: 'en' })).status, 409)
    assert.equal(calls.length, 0)
    await prepare()
    assert.deepEqual(await readFile(cachePath), original)

    const analysis = await server.post(vision, { language: 'en' })
    assert.equal(analysis.status, 200)
    const saved = await analysis.json()
    assert.equal(saved.reused, false)
    assert.equal(saved.report.summary, report.summary)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, '/v1/chat/completions')
    assert.equal(calls[0].auth, 'Bearer test-key')
    for (const privateValue of [root, asset.id, asset.hash, 'private-name', 'test-key']) {
      assert.ok(!calls[0].body.includes(privateValue))
    }
    const payload = JSON.parse(calls[0].body)
    assert.equal(payload.model, 'synthetic-vision')
    assert.deepEqual(payload.messages[1], { role: 'user', content: [{
      type: 'image_url', image_url: { url: 'data:image/png;base64,' + original.toString('base64') },
    }] })
    assert.equal((await inspect()).report.model, 'synthetic-vision')
    assert.equal((await (await server.post(vision, { language: 'en' })).json()).reused, true)
    assert.equal((await inspect('ru')).report, null)
    assert.deepEqual(await (await assistant('ru')).json(), { status: 'ready', language: 'en', report: saved.report })
    assert.deepEqual(await (await assistant('en', null)).json(), { status: 'ready', language: 'en', report: saved.report })
    assert.equal((await assistant('ru', restricted)).status, 404)
    assert.equal((await assistant('ru', { ...project, revision: project.revision + 1 })).status, 409)
    assert.deepEqual(await shortlist('scarlet models', false), [])
    assert.deepEqual(await shortlist('scarlet models', true, restricted), [])
    assert.deepEqual(await shortlist('scarlet models under 1 triangle'), [])
    assert.deepEqual(await shortlist('scarlet textures'), [])
    assert.deepEqual(await shortlist('pennant models'), [])
    const [match] = await shortlist('scarlet models')
    assert.equal(match.id, asset.id)
    assert.deepEqual(match.reasons, [{ source: 'visual', term: 'scarlet' }])
    assert.deepEqual(match.visualEvidence, { language: 'en', model: saved.report.model, analyzedAt: saved.report.analyzedAt })
    assert.equal(calls.length, 1)

    answer = () => JSON.stringify({ ...report, tags: ['bad\u0000text'] })
    assert.equal((await server.post(vision, { language: 'en', refresh: true })).status, 502)
    assert.deepEqual((await inspect()).report, saved.report)
    const scoped = new AssetIndex(database, { readOnly: true })
    try {
      assert.equal(await savedPreviewReport(scoped, asset.id, { language: 'en', libraryIds: [] }), null)
      assert.deepEqual((await savedPreviewReport(scoped, asset.id, { language: 'en', libraryIds: [library.id] })).report, saved.report)
      const offline = visionCatalog(scoped, cache, visionProvider({}))
      assert.deepEqual((await offline.status(asset.id, { language: 'en' })).report, saved.report)
    } finally {
      await scoped.close()
    }
    await server.post('/api/index/thumbnail-cache/clear', {})
    assert.equal((await inspect()).preview, 'missing')
    assert.deepEqual((await inspect()).report, saved.report)
    assert.deepEqual((await (await assistant('en')).json()).report, saved.report)
    await prepare()

    const index = await AssetIndex.open(database)
    try {
      let remoteRequests = 0
      const remote = { state: 'ready', host: 'example.invalid', model: 'remote-test', remote: true, key: 'a'.repeat(64) }
      const remoteVision = visionCatalog(index, cache, { ...remote, status: remote, async analyze(image) {
        assert.deepEqual(image, original)
        remoteRequests++
        return report
      } })
      const { confirmation } = await remoteVision.status(asset.id)
      await assert.rejects(remoteVision.analyze(asset.id, { confirmation }), /Подтвердите/)
      await assert.rejects(remoteVision.analyze(asset.id, { allowRemote: true, language: 'en', confirmation }), /Подтвердите/)
      assert.equal(remoteRequests, 0)
      assert.equal((await remoteVision.analyze(asset.id, { allowRemote: true, confirmation })).report.model, 'remote-test')
      assert.equal((await (await assistant('ru')).json()).report.model, 'remote-test')
      assert.equal(remoteRequests, 1)
    } finally {
      await index.close()
    }

    answer = async () => {
      await writeFile(source, obj.replace('1 0 0', '2 0 0'))
      return JSON.stringify(report)
    }
    assert.equal((await server.post(vision, { language: 'en', refresh: true })).status, 409)
    assert.equal((await inspect()).status, 'stale')
    assert.equal((await inspect()).report, null)
    assert.deepEqual(await (await assistant('en')).json(), { status: 'stale', language: 'en', report: null })
    assert.deepEqual(await shortlist('scarlet models'), [])
    assert.equal((await scan()).status, 200)
    assert.equal((await inspect()).report, null)
    assert.equal((await server.post(projects + '/' + project.id, { ...projectInput, archived: true,
      revision: project.revision })).status, 200)
    assert.equal((await assistant('en')).status, 409)
  } finally {
    await server.close()
  }
})

test('vision provider requires HTTPS for external hosts and rejects credentials in URLs', () => {
  const config = url => visionProvider({ ASSET_VIEWER_VISION_URL: url, ASSET_VIEWER_VISION_MODEL: 'model' })
  assert.equal(config('http://example.invalid/v1').state, 'invalid')
  assert.equal(config('https://user:pass@example.invalid/v1').state, 'invalid')
  assert.equal(config('https://example.invalid/v1?secret=key').state, 'invalid')
  assert.equal(config('https://example.invalid/v1').status.remote, true)
  assert.equal(config('http://localhost:1234/v1').status.host, '127.0.0.1:1234')
})

test('preview status observes a completed publication after reading the old cache state', async t => {
  const directory = await testDirectory(t)
  const root = join(directory, 'models')
  await mkdir(root)
  await writeFile(join(root, 'sample.obj'), obj)
  const index = await AssetIndex.open(join(directory, 'index.sqlite'))
  const cache = new ThumbnailCache(join(directory, 'cache'))
  const imageHash = createHash('sha256').update(fixtureTexture).digest('hex')
  try {
    const { id } = await index.connect(root)
    await index.scan(id)
    const { assets: [asset] } = index.search({ kind: 'model' })
    const plan = index.thumbnailSource(asset.id)
    async function duringCacheRead(check, lookup) {
      await cache.clear()
      const job = index.jobs.enqueueThumbnail(plan)
      assert.equal(index.jobs.claim('status-publisher', 'thumbnail').id, job.id)
      let reads = 0
      const result = await check(async (...args) => {
        const old = await lookup(...args)
        if (++reads === 1) {
          assert.equal(old, null)
          await cache.put(plan.key, fixtureTexture, undefined, rename =>
            index.jobs.completeThumbnail(job.id, 'status-publisher', () => {
              index.similarity.save(plan, { imageHash, visualHash: 'a'.repeat(64), descriptor: Buffer.alloc(576) })
              rename()
            }))
        }
        return old
      })
      assert.equal(reads, 2)
      assert.equal(index.jobs.latestThumbnail(asset.id, plan.key).id, job.id)
      return result
    }

    const provider = { state: 'ready', remote: true, key: 'b'.repeat(64) }
    const vision = await duringCacheRead(readVerified => visionCatalog(index, { readVerified }, provider).status(asset.id),
      (key, hash) => cache.readVerified(key, hash))
    assert.equal(vision.preview, 'available')
    assert.equal(vision.confirmation, createHash('sha256').update(
      JSON.stringify([asset.id, plan.key, imageHash, provider.key, 'ru'])).digest('hex'))
    const normal = await duringCacheRead(get => assetThumbnail(index, { get }, asset.id, { enqueue: true }),
      key => cache.get(key))
    assert.equal(normal.status, 'available')
    assert.equal(normal.size, fixtureTexture.length)
    await cache.clear()
    assert.equal((await assetThumbnail(index, cache, asset.id, { verified: true })).status, 'missing')
    assert.equal((await visionCatalog(index, cache, provider).status(asset.id)).preview, 'missing')
  } finally {
    await index.close()
  }
})
