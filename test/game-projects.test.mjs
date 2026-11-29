import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { encodePngScanlines } from '../core/files/png.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

const cli = fileURLToPath(new URL('../scripts/asset-viewer.mjs', import.meta.url))
const triangle = 'v 0 0 0\nv 1 0 0\nv 0 0 1\nf 1 2 3\n'
const source = 'mtllib Pine.mtl\n' + triangle
const route = '/api/index/projects'
const ids = page => page.assets.map(asset => asset.id)

test('game projects shortlist by text, allowed libraries and measured limits, and preserve collections across restart', async t => {
  const root = await testDirectory(t)
  const allowed = join(root, 'Forest')
  const restricted = join(root, 'Private')
  await Promise.all([mkdir(allowed), mkdir(restricted)])
  const model = join(allowed, 'StylizedPine.obj')
  await Promise.all([
    writeFile(model, source),
    writeFile(join(allowed, 'Pine.mtl'), 'newmtl pine\nKd 0.3 0.5 0.2\nmap_Kd Pine.png\n'),
    writeFile(join(allowed, 'Pine.png'), encodePngScanlines(8, 8, Buffer.alloc(200))),
    writeFile(join(allowed, 'PineBig.obj'), triangle + 'f 3 2 1\n'),
    writeFile(join(allowed, 'PineExcluded.obj'), '# excluded\n' + triangle),
    writeFile(join(allowed, 'PineUnknown.fbx'), 'synthetic missing metrics'),
    writeFile(join(allowed, 'PineUnsupported.png'), 'synthetic missing dimensions'),
    writeFile(join(allowed, 'Cottage.obj'), triangle),
    writeFile(join(restricted, 'StylizedPineSecret.obj'), triangle),
  ])
  let app = await startServer(root)
  const request = async (path, status = 200) => {
    const response = await app.request(path)
    assert.equal(response.status, status, await response.clone().text())
    return response.json()
  }
  const post = async (path, input, status = 200, headers) => {
    const response = await app.post(path, input, headers)
    assert.equal(response.status, status, await response.clone().text())
    return response.json()
  }
  const env = { ...process.env, ASSET_VIEWER_DATA_DIR: join(root, 'data') }
  try {
    const connect = async path => (await post('/api/index/libraries', { path }, 201)).library
    const visible = await connect(allowed)
    const hidden = await connect(restricted)
    const scan = library => post('/api/index/libraries/' + library.id + '/scan', {})
    await scan(visible)
    await scan(hidden)
    const find = async name => (await request('/api/index/search?q=' + encodeURIComponent(name))).assets.find(asset => asset.name === name)
    const pine = await find('StylizedPine.obj')
    const excluded = await find('PineExcluded.obj')
    const secret = await find('StylizedPineSecret.obj')
    const big = await find('PineBig.obj')
    await post('/api/index/assets/' + excluded.id, { review: 'excluded' })

    const input = { name: 'Лесная рыбалка', engine: 'defold', platform: 'ПК', genre: 'Рыбалка', style: 'Стилизация',
      brief: 'Рыбалка у озера в сосновом лесу', libraryIds: [visible.id],
      limits: { maxTriangles: 1, maxTextureEdge: 8 }, maxFileMiB: 1 }
    await post(route, input, 403, { Origin: 'http://external.invalid' })
    await post(route, { ...input, engine: 'unsupported' }, 400)
    const { project } = await post(route, input, 201)
    const url = route + '/' + project.id
    const { collections: [defaultCollection] } = await request(url)
    await post(url, { ...input, revision: project.revision + 1 }, 409)
    const filter = new URLSearchParams({ q: 'Подбери сосны, модели до 1 треугольника' })
    const result = await request(url + '/recommend?' + filter)
    assert.deepEqual(ids(result), [pine.id])
    assert.ok(result.assets[0].reasons.some(reason => reason.term === 'pine' && reason.source === 'name'))
    assert.deepEqual(result.assets[0].checks.map(check => check.status), ['pass', 'pass'])
    const texture = await request(url + '/recommend?' + new URLSearchParams({ q: 'текстуры сосен', type: 'texture' }))
    assert.deepEqual(texture.assets.map(asset => asset.name), ['Pine.png'])
    assert.equal(texture.rejected, 1)
    assert.deepEqual(ids(await request(url + '/recommend?' + new URLSearchParams({ q: 'модели сосен менее 1 треугольника' }))), [])

    const brief = '1. Модели сосен до 1 треугольника\n- pine textures\n• audio qzunmatched99'
    const assistant = '/api/index/assistant'
    await post(assistant, { projectId: project.id, brief }, 403, { Origin: 'http://external.invalid' })
    await post(assistant, { brief: ['one', 'two', 'three', 'four', 'five', 'six', 'seven'].join('\n') }, 400)
    await post(assistant, { brief: 'x'.repeat(301) }, 400)
    await post(assistant, { brief, allowRemote: true }, 400)
    const shortlist = await post(assistant, { projectId: project.id, brief })
    assert.equal(shortlist.project.revision, project.revision)
    assert.deepEqual([shortlist.covered, shortlist.total], [2, 3])
    assert.deepEqual(shortlist.groups.map(group => group.assets.map(asset => asset.name)),
      [['StylizedPine.obj'], ['Pine.png'], []])
    assert.deepEqual(shortlist.groups.map(group => group.types), [['model'], ['texture'], ['audio']])
    assert.deepEqual(shortlist.groups[0].limits, input.limits)
    assert.equal(shortlist.groups[1].rejected, 1)
    const free = await post(assistant, { brief: 'pine models' })
    assert.equal(free.project, null)
    assert.ok(ids(free.groups[0]).includes(secret.id))
    const { stdout: assistantOutput } = await promisify(execFile)(process.execPath,
      [cli, 'project-shortlist', project.id, brief, '--json'], { env, windowsHide: true })
    assert.deepEqual(JSON.parse(assistantOutput), shortlist)

    const mixedBrief = 'pine models up to 1 triangle\npine models up to 2 triangles'
    const { project: mixed } = await post(route, { ...input, name: 'Два бюджета', brief: mixedBrief,
      limits: { maxTriangles: 2 } }, 201)
    const mixedPlan = await post(assistant, { projectId: mixed.id, brief: mixedBrief })
    assert.deepEqual(mixedPlan.groups.map(group => group.limits.maxTriangles), [1, 2])
    assert.ok(!ids(mixedPlan.groups[0]).includes(big.id))
    assert.ok(ids(mixedPlan.groups[1]).includes(big.id))
    const mixedUrl = route + '/' + mixed.id
    const { collections: [mixedCollection] } = await request(mixedUrl)
    const mixedQuery = '?collection=' + mixedCollection.id
    await post(mixedUrl + '/members' + mixedQuery, { action: 'add', assetIds: [big.id] })
    assert.equal((await request(mixedUrl + '/export-plan' + mixedQuery)).assets[0].budget, 'pass')

    const { collection } = await post(url + '/collections', { name: 'Сосны' }, 201)
    assert.equal((await post(url + '/collections', { name: 'сосны' }, 409)).code, 'project-collection-exists')
    const members = url + '/members?collection=' + collection.id
    const plan = url + '/export-plan?collection=' + collection.id
    await post(members, { action: 'add', assetIds: [pine.id, secret.id] }, 400)
    assert.deepEqual(ids(await request(members)), [])
    assert.equal((await post(members, { action: 'add', assetIds: [pine.id, big.id, pine.id] })).changed, 2)
    assert.equal((await post(members, { action: 'add', assetIds: [pine.id] })).changed, 0)
    assert.deepEqual(ids(await request(url + '/members?collection=' + defaultCollection.id)), [])
    const prepared = await request(plan)
    const copy = prepared.assets.find(entry => entry.source.id === pine.id)
    assert.equal(copy.status, 'ready')
    assert.equal(copy.source.hash, pine.hash)
    assert.deepEqual(new Set(copy.dependencies.map(item => item.name)), new Set(['Pine.mtl', 'Pine.png']))
    assert.equal(prepared.assets.find(entry => entry.source.id === big.id).budget, 'fail')
    assert.equal(copy.source.root, undefined)
    const { stdout } = await promisify(execFile)(process.execPath,
      [cli, 'project-recommend', project.id, filter.get('q'), '--json'], { env, windowsHide: true })
    assert.deepEqual(ids(JSON.parse(stdout)), [pine.id])

    await app.close()
    app = await startServer(root)
    assert.equal((await request(url)).project.brief, input.brief)
    assert.equal((await request(members)).assets.length, 2)
    await rename(model, join(allowed, 'RenamedPine.obj'))
    assert.equal((await request(plan)).assets.find(entry => entry.source.id === pine.id).status, 'rescan-required')
    await scan(visible)
    assert.equal((await request(members)).assets.find(asset => asset.id === pine.id).name, 'RenamedPine.obj')
    assert.equal(await readFile(join(allowed, 'RenamedPine.obj'), 'utf8'), source)

    const { project: globalProject } = await post(route, { ...input, name: 'Общий каталог', libraryIds: [] }, 201)
    const globalUrl = route + '/' + globalProject.id
    const { collections: [globalCollection] } = await request(globalUrl)
    await post(globalUrl + '/members?collection=' + globalCollection.id, { action: 'add', assetIds: [pine.id, secret.id] })
    const client = new Client({ name: 'scoped-project-fixture', version: '1.0.0' })
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, 'mcp'],
      env: { ...env, ASSET_VIEWER_MCP_LIBRARIES: visible.id, ASSET_VIEWER_MCP_PROJECTS: globalProject.id }, stderr: 'pipe' }))
    try {
      async function readTool(name, args) {
        const result = await client.callTool({ name, arguments: args })
        assert.equal(result.isError, undefined, JSON.stringify(result.content))
        return JSON.parse(result.content[0].text)
      }
      assert.deepEqual((await readTool('list_game_projects', {})).projects.map(item => item.id), [globalProject.id])
      const denied = await client.callTool({ name: 'get_game_project', arguments: { id: project.id } })
      assert.equal(denied.isError, true)
      assert.deepEqual(ids(await readTool('list_project_collection', { id: globalProject.id, collectionId: globalCollection.id })), [pine.id])
      const recommendation = await readTool('recommend_project_assets', { id: globalProject.id, q: 'pine models' })
      assert.deepEqual(ids(recommendation), [pine.id])
      const scopedShortlist = await readTool('plan_project_shortlist', { id: globalProject.id, brief })
      assert.deepEqual(scopedShortlist.groups.map(group => group.assets.map(asset => asset.name)),
        [['RenamedPine.obj'], ['Pine.png'], []])
      assert.ok(!JSON.stringify(scopedShortlist).includes('Secret'))
      assert.equal((await client.callTool({ name: 'plan_project_shortlist', arguments: { id: project.id, brief } })).isError, true)
      const scopedPlan = await readTool('plan_project_export', { id: globalProject.id, collectionId: globalCollection.id })
      assert.deepEqual(scopedPlan.assets.map(item => item.source.id), [pine.id])
      assert.ok(!JSON.stringify(scopedPlan).includes('Secret'))
    } finally {
      await client.close()
    }
    const { project: archived } = await post(url, { ...input, archived: true, revision: project.revision })
    assert.equal(archived.archived, true)
    await post(assistant, { projectId: archived.id, brief }, 409)
    await post(members, { action: 'remove', assetIds: [pine.id] }, 409)
    await post(url, { ...input, revision: archived.revision })
    assert.equal((await post(members, { action: 'remove', assetIds: [pine.id] })).changed, 1)
    assert.equal(await readFile(join(allowed, 'RenamedPine.obj'), 'utf8'), source)
  } finally {
    await app.close()
  }
})
