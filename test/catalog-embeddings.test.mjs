import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { embeddingProvider, EmbeddingProviderError } from '../core/catalog/embeddings/provider.mjs'
import { semanticCatalog } from '../core/catalog/embeddings/search.mjs'
import { AssetIndex } from '../core/index/asset-index.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

const triangle = 'v 0 0 0\nv 0 1 0\nv 1 0 0\nf 1 2 3\n'
const cli = fileURLToPath(new URL('../scripts/asset-viewer.mjs', import.meta.url))
const names = page => page.assets.map(asset => asset.name)

async function providerFixture(t) {
  const calls = []
  let behavior
  const provider = createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const payload = JSON.parse(Buffer.concat(chunks))
    calls.push({ payload, method: request.method, path: request.url, authorization: request.headers.authorization })
    if (behavior) return behavior(response, payload)
    const data = payload.input.map((text, index) => ({
      index, embedding: /pine|conifer/i.test(text) ? [2, 0] : [-0.8, 0.2],
    })).reverse()
    response.end(JSON.stringify({ data }))
  }).listen(0, '127.0.0.1')
  await once(provider, 'listening')
  t.after(() => new Promise(resolve => provider.close(resolve)))
  const env = { ASSET_VIEWER_EMBEDDING_URL: 'http://127.0.0.1:' + provider.address().port + '/v1/',
    ASSET_VIEWER_EMBEDDING_MODEL: 'synthetic-fixture', ASSET_VIEWER_EMBEDDING_API_KEY: 'fixture-only' }
  return { calls, env, behave: next => { behavior = next } }
}

test('hybrid HTTP and CLI search use a real HTTP adapter, keep request data scoped, and maintain cached vectors', async t => {
  const fixture = await providerFixture(t)
  const root = await testDirectory(t)
  const library = join(root, 'private-folder-marker')
  const models = join(library, 'Models')
  const data = join(root, 'data')
  const dbPath = join(data, 'index.sqlite')
  await mkdir(models, { recursive: true })
  await Promise.all([
    writeFile(join(models, 'Pine.obj'), '# private-payload-marker\n' + triangle),
    writeFile(join(models, 'BigPine.obj'), triangle + 'v 0 -1 0\nf 1 3 4\n'),
    writeFile(join(models, 'Cabin.obj'), triangle),
    writeFile(join(models, 'PineAudio.wav'), 'RIFF fixture'),
  ])
  let index = await AssetIndex.open(dbPath)
  const { id: libraryId } = await index.connect(library)
  const { id: secondLibraryId } = await index.connect(models)
  await index.scan(libraryId)
  await index.scan(secondLibraryId)
  const [pine] = index.search({ q: 'Models/Pine.obj', libraryId }).assets
  index.updateAsset(pine.id, { note: 'private-note-marker', tags: ['manual-tag-marker'] })
  await index.close()
  const legacy = new DatabaseSync(dbPath)
  legacy.exec('DROP TABLE asset_vectors; ALTER TABLE asset_intelligence DROP COLUMN embedding_key; PRAGMA user_version = 19')
  legacy.close()

  const app = await startServer(root, fixture.env)
  try {
    const route = '/api/index/semantic'
    const status = async id => (await app.request(route + '?library=' + id)).json()
    const post = async (action, args) => {
      const response = await app.post(route + '/' + action, { libraryId, ...args })
      assert.equal(response.status, 200, await response.clone().text())
      return response.json()
    }
    const q = 'Pick a conifer up to 1 triangle'
    assert.equal((await status(libraryId)).coverage.total, 4)
    assert.equal((await post('search', { q })).semantic.reason, 'empty')
    await app.request('/api/index/search?mode=smart&q=pine')
    assert.equal(fixture.calls.length, 0)
    const forbidden = await app.post(route + '/build', { libraryId }, { Origin: 'http://other.invalid' })
    assert.equal(forbidden.status, 403)
    assert.equal((await app.post(route + '/build', { libraryId, limit: 65 })).status, 400)
    assert.equal(fixture.calls.length, 0)

    const build = await post('build', {})
    assert.deepEqual(build.coverage, { total: 4, indexed: 4 })
    assert.equal(build.written, 4)
    assert.deepEqual((await status(secondLibraryId)).coverage, { total: 4, indexed: 0 })
    assert.equal((await post('build', {})).written, 0)
    const [call] = fixture.calls
    assert.deepEqual([call.method, call.path, call.authorization], ['POST', '/v1/embeddings', 'Bearer fixture-only'])
    assert.equal(call.payload.encoding_format, 'float')
    assert.equal(call.payload.model, 'synthetic-fixture')
    assert.equal(call.payload.input.length, 4)
    assert.ok(call.payload.input.some(text => text.includes('Pine.obj\n')))
    assert.doesNotMatch(call.payload.input.join(' '), /private-|manual-tag-marker|Models[\\/]/)
    assert.doesNotMatch(JSON.stringify(build), /fixture-only/)

    const result = await post('search', { q, kind: 'model' })
    assert.deepEqual(names(result), ['Pine.obj'])
    assert.equal(result.semantic.used, true)
    assert.equal(result.semantic.compared, 2)
    assert.equal(result.assets[0].note, 'private-note-marker')
    assert.ok(!Object.hasOwn(result.assets[0], 'root'))
    assert.deepEqual(fixture.calls.at(-1).payload.input, [q])
    const { stdout } = await promisify(execFile)(process.execPath,
      [cli, 'search', q, '--semantic', '--kind', 'model', '--library', libraryId, '--json'],
      { env: { ...process.env, ...fixture.env, ASSET_VIEWER_DATA_DIR: data }, windowsHide: true })
    assert.deepEqual(JSON.parse(stdout), result)

    fixture.behave((response, { input }) => response.end(JSON.stringify({ data: input.map((_, i) =>
      ({ index: i, embedding: [1, 2, 3] })) })))
    assert.equal((await post('search', { q })).semantic.reason, 'dimensions')
    fixture.behave(response => {
      response.writeHead(500)
      response.end('should never surface provider response')
    })
    const fallback = await post('search', { q: 'pine models up to 1 triangle' })
    assert.deepEqual(names(fallback), ['Pine.obj'])
    assert.equal(fallback.semantic.reason, 'provider-error')
    assert.doesNotMatch(JSON.stringify(fallback), /should never surface/)
    fixture.behave(undefined)

    index = await AssetIndex.open(dbPath)
    try {
      const provider = embeddingProvider(fixture.env)
      const catalog = semanticCatalog(index, provider)
      index.updateAsset(pine.id, { note: 'changed-private-note' })
      assert.equal(catalog.status(libraryId).coverage.indexed, 4)
      await rename(join(models, 'Pine.obj'), join(models, 'Spruce.obj'))
      await index.scan(libraryId)
      assert.equal(catalog.status(libraryId).coverage.indexed, 3)
      const revised = semanticCatalog(index, embeddingProvider({ ...fixture.env, ASSET_VIEWER_EMBEDDING_REVISION: '2' }))
      assert.equal(revised.status(libraryId).coverage.indexed, 0)
      let externalCalls = 0
      const externalProvider = { ...provider, remote: true, embed: (...args) => {
        externalCalls++
        return provider.embed(...args)
      } }
      const external = semanticCatalog(index, externalProvider)
      await assert.rejects(external.search({ libraryId, q, allowRemote: 'true' }), /Подтвердите/)
      await assert.rejects(external.build({ libraryId, allowRemote: false }), /Подтвердите/)
      assert.equal(externalCalls, 0)
      const duringScan = semanticCatalog(index, {
        ...provider,
        async embed(texts, options) {
          const vectors = await provider.embed(texts, options)
          await rename(join(models, 'Spruce.obj'), join(models, 'Fir.obj'))
          await index.scan(libraryId)
          return vectors
        },
      })
      assert.equal((await duringScan.build({ libraryId })).written, 0)
      assert.equal((await external.build({ libraryId, allowRemote: true })).written, 1)
      assert.equal((await external.search({ libraryId, q, allowRemote: true })).semantic.used, true)
      assert.equal(externalCalls, 2)
      const browser = semanticCatalog(index, externalProvider, { bindConfirmation: true })
      const { confirmation } = browser.status(libraryId)
      await assert.rejects(browser.search({ libraryId, q, allowRemote: true }), /Подтвердите/)
      assert.equal((await browser.search({ libraryId, q, allowRemote: true, confirmation })).semantic.used, true)
      assert.equal(externalCalls, 3)
    } finally { await index.close() }
  } finally { await app.close() }
})

test('embedding adapter rejects redirects, invalid provider settings, and malformed or zero vectors', async t => {
  const { calls, env, behave } = await providerFixture(t)
  const provider = embeddingProvider(env)
  assert.equal(embeddingProvider({}).state, 'disabled')
  for (const url of ['http://example.com/v1', 'https://user:pw@example.com/v1', 'https://example.com/v1?secret=x']) {
    assert.equal(embeddingProvider({ ...env, ASSET_VIEWER_EMBEDDING_URL: url }).state, 'invalid')
  }
  assert.equal(embeddingProvider({ ...env, ASSET_VIEWER_EMBEDDING_URL: 'https://example.com/v1' }).remote, true)
  behave(response => { response.writeHead(307, { Location: '/do-not-follow' }); response.end() })
  await assert.rejects(provider.embed(['example']), EmbeddingProviderError)
  assert.equal(calls.length, 1)
  for (const data of [
    [{ index: 0, embedding: [0, 0] }],
    [{ index: 0, embedding: [null, 1] }],
    [{ index: 0, embedding: [1] }, { index: 0, embedding: [2] }],
    [{ index: 0, embedding: [1] }, { index: 1, embedding: [1, 2] }],
  ]) {
    behave(response => response.end(JSON.stringify({ data })))
    await assert.rejects(provider.embed(data.map(() => 'example')), /некорректный ответ/)
  }
})
