import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { AssetIndex } from '../core/index/asset-index.mjs'

const sizes = process.argv.slice(2).map(Number)
if (!sizes.length) sizes.push(100, 1000, 10000)
if (sizes.some(size => !Number.isInteger(size) || size < 1 || size > 50000)) {
  throw new Error('Supply synthetic library sizes from 1 to 50000.')
}
const directory = await mkdtemp(join(tmpdir(), 'asset-viewer-benchmark-'))
try {
  const database = join(directory, 'index.sqlite')
  const index = await AssetIndex.open(database)
  try {
    for (const [run, size] of sizes.entries()) {
      const library = join(directory, 'library-' + run)
      await mkdir(library)
      for (let start = 0; start < size; start += 64) {
        await Promise.all(Array.from({ length: Math.min(64, size - start) }, (_, offset) => {
          const id = start + offset
          return writeFile(join(library, 'bench-' + id + '.obj'), 'o fixture_' + id + '\nv 0 0 0\n')
        }))
      }
      const { id } = await index.connect(library)
      const started = performance.now()
      const first = await index.scan(id)
      const rescanning = performance.now()
      const second = await index.scan(id)
      const unchangedScanMs = Math.round(performance.now() - rescanning)
      const measure = action => {
        const samples = []
        for (let iteration = 0; iteration < 100; iteration++) {
          const before = performance.now()
          action(iteration)
          samples.push(performance.now() - before)
        }
        samples.sort((left, right) => left - right)
        return { p50: Number(samples[49].toFixed(3)), p95: Number(samples[94].toFixed(3)) }
      }
      const search = query => measure(iteration => {
        const asset = (iteration * 131) % size
        const found = index.search({ ...query(asset), libraryId: id, limit: 25 })
        if (!found.assets.some(row => row.name === 'bench-' + asset + '.obj')) throw new Error('Search missed the benchmark model.')
      })
      const textSearchMs = search(asset => ({ q: 'bench-' + asset + '.obj' }))
      const smartSearchMs = search(asset => ({ q: 'найди модель bench ' + asset, mode: 'smart' }))
      const expected = sizes.slice(0, run + 1).reduce((total, count) => total + count, 0)
      const overviewMs = measure(() => {
        const { counts } = index.overview()
        if (counts.libraries !== run + 1 || counts.assets !== expected) throw new Error('Overview missed indexed files.')
      })
      const [databaseFile, journal] = await Promise.all([stat(database), stat(database + '-wal')])
      console.log(JSON.stringify({ files: size, firstScanMs: Math.round(rescanning - started),
        unchangedScanMs, textSearchMs, smartSearchMs, overviewMs, databaseBytes: databaseFile.size, walBytes: journal.size,
        hashed: first.hashed, reused: second.reused }))
    }
  } finally { await index.close() }
} finally { await rm(directory, { recursive: true, force: true }) }
