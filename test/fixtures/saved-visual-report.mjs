import assert from 'node:assert/strict'
import { AssetIndex } from '../../core/index/asset-index.mjs'

export async function saveFixtureVisualReport(database, assetId, report) {
  const index = await AssetIndex.open(database)
  try {
    const plan = index.thumbnailSource(assetId)
    const digest = index.similarity.previewDigest(plan)
    assert.ok(digest)
    const row = index.previewReports.read(plan, 'en', digest) ?? index.previewReports.save(plan, 'en', digest,
      { model: 'fixture-vision', host: '127.0.0.1', key: '7'.repeat(64) }, report)
    assert.ok(row)
    return row.report
  } finally {
    await index.close()
  }
}
