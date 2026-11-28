import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { AssetIndex } from '../core/index/asset-index.mjs'
import { schemaVersion } from '../core/index/index-schema.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

const settings = '/api/index/settings'
const diagnostics = '/api/index/diagnostics'
const cli = fileURLToPath(new URL('../scripts/asset-viewer.mjs', import.meta.url))
const run = promisify(execFile)
const unsetProviders = Object.fromEntries(['EMBEDDING', 'VISION'].flatMap(provider =>
  ['URL', 'MODEL', 'REVISION', 'API_KEY'].map(key => ['ASSET_VIEWER_' + provider + '_' + key, ''])))

test('provider settings stay local, survive a server restart and apply to CLI and HTTP without restart', { timeout: 15000 }, async t => {
  const directory = await testDirectory(t)
  const data = join(directory, 'data')
  const root = join(directory, 'assets')
  await mkdir(root)
  await writeFile(join(root, 'pine.obj'), 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n')
  const calls = []
  const fixture = createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const { model, input } = JSON.parse(Buffer.concat(chunks))
    calls.push({ model, authorization: request.headers.authorization })
    response.end(JSON.stringify({ data: input.map((_, index) => ({ index, embedding: [1, 2] })) }))
  }).listen(0, '127.0.0.1')
  await once(fixture, 'listening')
  t.after(() => new Promise(resolve => fixture.close(resolve)))
  const model = { url: 'http://127.0.0.1:' + fixture.address().port + '/v1', model: 'saved-test' }
  let server = await startServer(directory, unsetProviders)
  try {
    const initial = await (await server.request(settings)).json()
    assert.equal(initial.revision, 0)
    assert.equal(initial.providers.embedding.effective.state, 'disabled')
    assert.equal((await server.post(settings, { revision: 0, providers: { embedding: { ...model, apiKey: 'forbidden' } } })).status, 400)
    assert.equal((await server.post(settings, { revision: 0, providers: { vision: { ...model, url: 'https://user:secret@example.invalid/v1' } } })).status, 400)
    assert.equal((await server.post(settings, { revision: 0, providers: { embedding: model } },
      { Origin: 'http://example.invalid' })).status, 403)

    let response = await server.post(settings, { revision: 0, providers: { embedding: model } })
    assert.equal(response.status, 200, await response.clone().text())
    const saved = await response.json()
    assert.equal(saved.revision, 1)
    assert.equal(saved.providers.embedding.effective.model, model.model)
    assert.equal(saved.providers.embedding.source, 'profile')
    assert.equal(calls.length, 0)
    assert.equal((await server.post(settings, { revision: 0, providers: { embedding: null } })).status, 409)

    const { library } = await (await server.post('/api/index/libraries', { path: root })).json()
    assert.equal((await server.post('/api/index/libraries/' + library.id + '/scan', {})).status, 200)
    response = await server.post('/api/index/semantic/build', { libraryId: library.id })
    assert.equal(response.status, 200)
    assert.equal((await response.json()).written, 1)
    assert.deepEqual(calls, [{ model: model.model, authorization: undefined }])
    const status = async () => JSON.parse((await run(process.execPath, [cli, 'embedding-status', '--json'],
      { env: { ...process.env, ...unsetProviders, ASSET_VIEWER_DATA_DIR: data } })).stdout)
    assert.equal((await status()).provider.model, model.model)

    const setExternal = (revision, host) => ({
      revision, providers: { embedding: { ...model, url: 'https://' + host + '/v1' } },
    })
    assert.equal((await server.post(settings, setExternal(1, 'first.example.invalid'))).status, 200)
    const { confirmation } = await (await server.request('/api/index/semantic?library=' + library.id)).json()
    assert.equal(confirmation?.length, 64)
    assert.equal((await server.post(settings, setExternal(2, 'second.example.invalid'))).status, 200)
    const stale = await server.post('/api/index/semantic/build', { libraryId: library.id, allowRemote: true, confirmation })
    assert.equal(stale.status, 400)
    assert.match((await stale.json()).error, /Подтвердите/)
    assert.equal(calls.length, 1)

    await server.close()
    server = await startServer(directory, { ...unsetProviders, ASSET_VIEWER_EMBEDDING_URL: model.url,
      ASSET_VIEWER_EMBEDDING_MODEL: 'launch-test', ASSET_VIEWER_EMBEDDING_API_KEY: 'test-launch-secret' })
    const overridden = await (await server.request(settings)).json()
    assert.equal(overridden.revision, 3)
    assert.equal(overridden.providers.embedding.saved.url, 'https://second.example.invalid/v1')
    assert.equal(overridden.providers.embedding.source, 'environment')
    assert.equal(overridden.providers.embedding.effective.model, 'launch-test')
    assert.ok(!JSON.stringify(overridden).includes('test-launch-secret'))
    assert.equal(calls.length, 1)
  } finally {
    await server.close()
  }
})

test('diagnostics works with an empty or damaged profile and backs up a healthy index', { timeout: 15000 }, async t => {
  const directory = await testDirectory(t)
  const database = join(directory, 'data', 'index.sqlite')
  const root = join(directory, 'library')
  await mkdir(root)
  let server = await startServer(directory)
  try {
    const inspect = async () => (await server.request(diagnostics)).json()
    const check = async () => (await server.post(diagnostics + '/check', {})).json()
    assert.equal((await inspect()).index.state, 'missing')
    assert.equal((await check()).state, 'missing')
    assert.equal((await server.post(diagnostics + '/backup', {})).status, 409)
    await assert.rejects(readFile(database), { code: 'ENOENT' })
    assert.equal((await server.post('/api/index/libraries', { path: root })).status, 201)
    assert.equal((await inspect()).index.state, 'present')
    assert.deepEqual(await check(), { state: 'ok', version: schemaVersion, expected: schemaVersion })
    assert.equal((await server.post(diagnostics + '/backup', {}, { Origin: 'http://example.invalid' })).status, 403)
    const response = await server.post(diagnostics + '/backup', {})
    assert.equal(response.status, 200, await response.clone().text())
    const backup = new AssetIndex((await response.json()).path, { readOnly: true })
    try {
      assert.equal(backup.integrity().ok, true)
      assert.equal(backup.libraries()[0].name, 'library')
    } finally {
      await backup.close()
    }
    await server.close()
    const raw = new DatabaseSync(database)
    raw.exec('PRAGMA user_version = 999')
    raw.close()
    server = await startServer(directory)
    assert.deepEqual(await check(), { state: 'newer', version: 999, expected: schemaVersion })
    assert.equal((await server.post(diagnostics + '/backup', {})).status, 409)
    await server.close()
    const corrupt = Buffer.from('deliberately damaged fixture')
    await writeFile(database, corrupt)
    server = await startServer(directory)
    assert.equal((await check()).state, 'damaged')
    assert.deepEqual(await readFile(database), corrupt)
  } finally {
    await server.close()
  }
})
