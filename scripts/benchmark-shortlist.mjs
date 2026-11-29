import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { planShortlist } from '../core/catalog/assistant/shortlist.mjs'
import { AssetIndex } from '../core/index/asset-index.mjs'
import { model } from '../examples/defold-demo/media.mjs'

const count = Number(process.argv[2] ?? 25000)
const samples = Number(process.argv[3] ?? 30)
const reportCount = 320
if (!Number.isSafeInteger(count) || count < reportCount || count > 50000 ||
    !Number.isSafeInteger(samples) || samples < 5 || samples > 100) {
  throw new Error('Supply an asset count from 320 to 50000 and a sample count from 5 to 100.')
}
const source = { model: 'benchmark-fixture', key: '1'.repeat(64), host: '127.0.0.1' }
const digest = '2'.repeat(64)
const reports = 'Iridescent lattice with vermilion glass, filigree detail, twisted copper and stained enamel'
const query = ['iridescent models', 'vermilion models', 'filigree models',
  'twisted models', 'stained models', 'enamel models'].join('\n')
const mesh = model(false)
const triangle = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'
const root = await mkdtemp(join(tmpdir(), 'asset-viewer-shortlist-'))
const folder = join(root, 'library')
const index = await AssetIndex.open(join(root, 'index.sqlite'))
try {
  await mkdir(folder)
  for (let start = 0; start < count; start += 64) {
    await Promise.all(Array.from({ length: Math.min(64, count - start) }, (_, offset) => {
      const id = start + offset
      return id < reportCount ?
        writeFile(join(folder, 'pine-panel-' + id + '.glb'), mesh) :
        writeFile(join(folder, 'catalog-' + id + '.obj'), 'o fixture_' + id + '\n' + triangle)
    }))
  }
  const library = await index.connect(folder)
  const scan = await index.scan(library.id)
  assert.equal(scan.assets, count)
  for (let start = 0; start < reportCount; start += 80) {
    const { assets } = index.search({ q: 'pine-panel-', libraryId: library.id, limit: 80, offset: start })
    assert.equal(assets.length, 80)
    for (const asset of assets) {
      const plan = index.thumbnailSource(asset.id)
      index.similarity.save(plan, { imageHash: digest, visualHash: '3'.repeat(64), descriptor: Buffer.alloc(576) })
      assert.ok(index.previewReports.save(plan, 'en', digest, source, { summary: reports, tags: [], suggestions: [] }))
    }
  }
  const project = index.projects.save({ name: 'Benchmark Defold', engine: 'defold', platform: 'Mobile', libraryIds: [library.id] })
  const original = index.thumbnailSource.bind(index)
  let thumbnailLookups = 0
  index.thumbnailSource = (...args) => {
    thumbnailLookups++
    return original(...args)
  }
  async function measure(brief, useVisualReports) {
    const times = []
    let totalLookups = 0
    for (let step = -5; step < samples; step++) {
      thumbnailLookups = 0
      const started = performance.now()
      const result = await planShortlist(index, { projectId: project.id, brief, useVisualReports })
      const elapsed = performance.now() - started
      assert.equal(result.covered, useVisualReports ? 6 : 1)
      for (const group of result.groups) {
        assert.equal(group.assets.length, 6)
        for (const asset of group.assets) {
          assert.equal(asset.ext, 'glb')
          assert.equal(asset.visualEvidence?.model, useVisualReports ? source.model : undefined)
          assert.ok(asset.checks.every(check => check.status === 'pass'))
        }
      }
      if (step < 0) continue
      totalLookups += thumbnailLookups
      times.push(elapsed)
    }
    times.sort((a, b) => a - b)
    const percentile = p => Number(times[Math.ceil(times.length * p) - 1].toFixed(2))
    return { p50Ms: percentile(0.5), p95Ms: percentile(0.95), thumbnailLookupsPerRequest: totalLookups / samples }
  }
  const catalog = await measure('pine models', false)
  const visual = await measure(query, true)
  console.log(JSON.stringify({ files: count, reports: reportCount, samples, catalog, visual }))
} finally {
  await index.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5 })
}
