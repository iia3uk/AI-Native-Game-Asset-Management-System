import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { planShortlist } from '../core/catalog/assistant/shortlist.mjs'
import { AssetIndex } from '../core/index/asset-index.mjs'
import { testDirectory } from './server-fixture.mjs'

const cli = fileURLToPath(new URL('../scripts/asset-viewer.mjs', import.meta.url))
const provider = { key: 'c'.repeat(64), host: '127.0.0.1', model: 'fixture-vision' }
const digest = 'a'.repeat(64)
const geometry = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'

test('v26 saved reports are searchable after migration and scoped in CLI and MCP', async t => {
  const root = await testDirectory(t)
  const database = join(root, 'index.sqlite')
  const initial = await AssetIndex.open(database)
  let visible, hidden, project, assetId
  try {
    const add = async (label, name, language) => {
      const folder = join(root, label)
      await mkdir(folder)
      await writeFile(join(folder, name), geometry)
      const library = await initial.connect(folder)
      await initial.scan(library.id)
      const { assets: [asset] } = initial.search({ libraryId: library.id, limit: 1 })
      const plan = initial.thumbnailSource(asset.id)
      initial.similarity.save(plan, { imageHash: digest, visualHash: 'b'.repeat(64), descriptor: Buffer.alloc(576) })
      assert.ok(initial.previewReports.save(plan, language, digest, provider, {
        summary: 'An iridescent lattice', tags: ['Vermilion'], suggestions: ['Use as a gateway'],
      }))
      return { library, asset }
    }
    const first = await add('Workshop', 'A01.obj', 'en')
    visible = first.library
    assetId = first.asset.id
    hidden = (await add('Private', 'Z01.obj', 'ru')).library
    project = initial.projects.save({ name: 'Valley', engine: 'defold' })
  } finally {
    await initial.close()
  }
  const legacy = new DatabaseSync(database)
  try {
    legacy.exec(`
      DROP TRIGGER preview_search_insert;
      DROP TRIGGER preview_search_update;
      DROP TRIGGER preview_search_delete;
      DROP TABLE preview_intelligence_search;
      ALTER TABLE preview_intelligence DROP COLUMN search_terms;
      PRAGMA user_version = 26;
    `)
  } finally {
    legacy.close()
  }
  const index = await AssetIndex.open(database)
  const brief = 'iridescent models'
  const request = { projectId: project.id, brief, useVisualReports: true }
  try {
    assert.equal(index.integrity().schemaVersion, 27)
    const initial = await planShortlist(index, request)
    assert.deepEqual(initial.groups[0].assets.map(asset => asset.name).sort(), ['A01.obj', 'Z01.obj'])
    assert.deepEqual((await planShortlist(index, { ...request, brief: 'vermilion models' })).groups[0].assets.map(asset => asset.name).sort(),
      ['A01.obj', 'Z01.obj'])
    const plan = index.thumbnailSource(assetId)
    assert.ok(index.previewReports.save(plan, 'en', digest, provider, { summary: 'A turquoise lattice', tags: [], suggestions: [] }))
    assert.deepEqual((await planShortlist(index, request)).groups[0].assets.map(asset => asset.name), ['Z01.obj'])
    assert.deepEqual((await planShortlist(index, { ...request, brief: 'turquoise models' })).groups[0].assets.map(asset => asset.name),
      ['A01.obj'])
  } finally {
    await index.close()
  }
  const env = { ...process.env, ASSET_VIEWER_DATA_DIR: root }
  const searched = await promisify(execFile)(process.execPath,
    [cli, 'project-shortlist', project.id, 'lattice models', '--visual-reports', '--json'], { env, windowsHide: true })
  const cliPlan = JSON.parse(searched.stdout)
  assert.equal(cliPlan.useVisualReports, true)
  assert.deepEqual(cliPlan.groups[0].assets.map(asset => asset.name).sort(), ['A01.obj', 'Z01.obj'])
  const client = new Client({ name: 'visual-recommendation-fixture', version: '1.0.0' })
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, 'mcp'],
    env: { ...env, ASSET_VIEWER_MCP_PROJECTS: project.id, ASSET_VIEWER_MCP_LIBRARIES: visible.id }, stderr: 'pipe' }))
  try {
    const response = await client.callTool({ name: 'plan_project_shortlist',
      arguments: { id: project.id, brief: 'lattice models', useVisualReports: true } })
    assert.equal(response.isError ?? false, false)
    const result = JSON.parse(response.content[0].text)
    assert.deepEqual(result.groups[0].assets.map(asset => asset.name), ['A01.obj'])
    assert.equal(result.groups[0].assets[0].visualEvidence.model, provider.model)
    assert.ok(!JSON.stringify(result).includes(hidden.id))
  } finally {
    await client.close()
  }
})
