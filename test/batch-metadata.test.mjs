import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { startServer, testDirectory } from './server-fixture.mjs'

test('batch metadata writes are atomic, update search and preserve file contents', { timeout: 20_000 }, async t => {
  let server
  t.after(() => server?.close())
  const root = await testDirectory(t)
  const first = join(root, 'first')
  const second = join(root, 'second')
  await Promise.all([mkdir(first), mkdir(second)])
  const pine = join(first, 'Pine.obj')
  const hill = join(second, 'Hill.obj')
  const mesh = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'
  await Promise.all([writeFile(pine, mesh), writeFile(hill, mesh)])
  server = await startServer(root)
  const get = async (path, status = 200) => {
    const response = await server.request('/api/index/' + path)
    assert.equal(response.status, status)
    return response.json()
  }
  const post = async (path, body, status = 200, headers) => {
    const response = await server.post('/api/index/' + path, body, headers)
    const value = await response.json()
    assert.equal(response.status, status, JSON.stringify(value))
    return value
  }
  const connect = async path => {
    const { library } = await post('libraries', { path }, 201)
    await post('libraries/' + library.id + '/scan', {})
    return library.id
  }
  await connect(first)
  const libraryId = await connect(second)
  const { assets } = await get('search')
  const a = assets.find(item => item.name === 'Pine.obj').id
  const b = assets.find(item => item.name === 'Hill.obj').id
  const record = async id => (await get('assets/' + id)).asset
  const update = (id, change) => post('assets/' + id, change)
  const batch = (assetIds, change, status, headers) => post('assets/batch', { assetIds, change }, status, headers)
  const ids = async (q, mode) => (await get('search?' + new URLSearchParams({ q, mode }))).assets.map(item => item.id).sort()
  const full = Array.from({ length: 32 }, (_, index) => 'tag-' + index)
  await update(a, { tags: ['discard-tag', 'Pine'], note: 'Keep this note', license: 'Local license' })
  await update(b, { tags: full })

  await batch([a, b], { category: 'Lighting', review: 'candidate', addTags: ['curated'] }, 400)
  assert.deepEqual(await ids('curated', 'text'), [])
  assert.equal((await record(a)).category, '')
  assert.equal((await record(a)).review, '')
  assert.deepEqual((await record(b)).tags, full)
  await batch([a], { addTags: ['curated'] }, 403, { Origin: 'https://example.invalid' })
  await batch([a], { addTags: ['curated'], removeTags: [' curated '] }, 400)
  await batch(Array(101).fill(a), { review: 'later' }, 400)
  await batch([a, randomUUID()], { review: 'later' }, 409)

  const change = { category: 'Lighting', review: 'candidate', addTags: ['curated', 'curated'],
    removeTags: ['discard-tag', 'tag-0'] }
  assert.deepEqual(await batch([a, b, a], change), { changed: 2 })
  assert.deepEqual(await batch([a, b], change), { changed: 0 })
  const pineRecord = await record(a)
  assert.deepEqual(pineRecord.tags, ['Pine', 'curated'])
  assert.equal(pineRecord.note, 'Keep this note')
  assert.equal(pineRecord.license, 'Local license')
  const hillRecord = await record(b)
  assert.deepEqual(hillRecord.tags, [...full.slice(1), 'curated'])
  assert.equal(hillRecord.category, 'Lighting')
  assert.equal(hillRecord.review, 'candidate')
  assert.deepEqual(await ids('discard-tag', 'text'), [])
  assert.deepEqual(await ids('curated', 'text'), [a, b].sort())
  assert.deepEqual(await ids('curated', 'smart'), [a, b].sort())
  assert.deepEqual(await batch([a, b], { category: '', review: '' }), { changed: 2 })
  assert.equal((await record(a)).category, '')
  assert.equal((await record(a)).review, '')
  assert.deepEqual(await Promise.all([readFile(pine, 'utf8'), readFile(hill, 'utf8')]), [mesh, mesh])

  await post('libraries/' + libraryId + '/disconnect', {})
  await batch([a, b], { review: 'later' }, 409)
  assert.equal(await connect(second), libraryId)
  await unlink(hill)
  await post('libraries/' + libraryId + '/scan', {})
  assert.ok((await record(b)).missingSince)
  await batch([a, b], { review: 'later' }, 409)
  assert.equal((await record(a)).review, '')
})
