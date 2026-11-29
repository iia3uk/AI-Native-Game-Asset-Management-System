import assert from 'node:assert/strict'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { makePak, wavTone } from '../fixtures/unreal-pak.mjs'
import { until, withInstalledViewer } from './renderer.mjs'
import { verifyInstalledDefoldExtension } from './defold-extension.mjs'

const [executable, root, phase, profile] = process.argv.slice(2)
if (!executable || !root || !['first', 'upgrade', 'reinstall'].includes(phase)) throw new Error('Invalid lifecycle test arguments.')
const source = join(root, 'library')
const destination = join(root, 'handoffs')
const bundle = join(source, 'geometry.bundle')
const pak = join(source, 'scene.pak')
const tone = wavTone()
const sourcePak = makePak([{ path: 'Audio/InstallTone.wav', content: tone }])
const sourceModel = 'o Pine\nv 0 0 0\nv 0 1 0\nv 1 0 0\nf 1 2 3\n'
const note = 'Saved before Windows Setup was run again'
const sourceBundle = new URL('../fixtures/decoder-ci/geometry.bundle', import.meta.url)
const receipt = join(root, 'catalog.json')

if (phase === 'first') {
  await Promise.all([source, destination, join(root, 'fab')].map(path => mkdir(path)))
  await Promise.all([
    copyFile(sourceBundle, bundle),
    writeFile(pak, sourcePak),
    writeFile(join(source, 'StylizedPine.obj'), sourceModel),
  ])
}

await withInstalledViewer(executable, root, profile, async page => {
  const { request, evaluate } = page
  const updates = await evaluate("window.assetViewerDesktop?.updates('status')")
  assert.deepEqual(updates, { enabled: true, version: await readFile(new URL('../../package.json', import.meta.url), 'utf8')
    .then(text => JSON.parse(text).version) })
  let expected
  if (phase === 'first') {
    assert.deepEqual((await request('/api/index/libraries')).libraries, [], 'A fresh desktop profile is required.')
    const { library } = await request('/api/index/libraries', { path: source })
    await request('/api/index/automation', { libraryId: library.id, enabled: false, revision: 0,
      defoldDestination: destination, settings: { formats: ['unityfs', 'unreal-pak'], exportFormats: 'glb',
        previews: false, duplicates: true } })
    const { run } = await request('/api/index/automation/' + library.id + '/start', {})
    const finished = await until(async () => {
      const { run: current } = await request('/api/index/automation/' + run.id)
      return current.finishedAt && current
    }, 'offline package automation', 90_000)
    assert.equal(finished.phase, 'complete', JSON.stringify(finished.report))
    assert.deepEqual(finished.report.defold.issues, [])
    const { jobs } = await request('/api/index/automation/' + run.id + '/jobs')
    const imports = jobs.filter(job => job.type === 'package-import')
    assert.deepEqual(imports.map(job => [job.format, job.status]).sort(),
      [['unityfs', 'completed'], ['unreal-pak', 'completed']])
    const exports = finished.report.defold.projects.flatMap(project => project.exports)
    assert.equal(exports.length, 2)
    for (const delivery of exports) {
      assert.equal(delivery.compatibility, 'bob-not-run')
      assert.match(await readFile(join(delivery.directory, delivery.collection), 'utf8'), /prototype: ".*\.go"/)
    }
    const result = await request('/api/index/search?' + new URLSearchParams({
      q: 'стилизованные сосны до 1 треугольника', mode: 'smart', kind: 'model', library: library.id,
    }))
    assert.equal(result.assets[0]?.name, 'StylizedPine.obj')
    assert.ok(result.assets[0].classification.tags.some(tag => tag.id === 'lowpoly'))
    const assetId = result.assets[0].id
    await verifyInstalledDefoldExtension(executable, root, profile, exports, assetId)
    await request('/api/index/assets/' + assetId, { note, tags: ['setup-test'], review: 'candidate' })
    expected = { libraryId: library.id, assetId, runId: run.id, deliveries: exports.length }
    await writeFile(receipt, JSON.stringify(expected), { flag: 'wx' })
  } else expected = JSON.parse(await readFile(receipt, 'utf8'))

  const { libraryId, assetId, runId, deliveries } = expected
  const { libraries } = await request('/api/index/libraries')
  assert.ok(libraries.some(library => library.id === libraryId && library.root.toLowerCase() === source.toLowerCase()))
  const { asset } = await request('/api/index/assets/' + assetId)
  assert.deepEqual([asset.note, asset.tags, asset.review], [note, ['setup-test'], 'candidate'])
  const { run } = await request('/api/index/automation/' + runId)
  assert.equal(run.phase, 'complete')
  assert.equal(run.report.defold.projects.flatMap(project => project.exports).length, deliveries)
  const sound = (await request('/api/index/search?q=InstallTone.wav')).assets.find(item => item.name === 'InstallTone.wav')
  const imported = libraries.find(library => library.id === sound?.libraryId)
  assert.ok(imported)
  assert.deepEqual(await readFile(join(imported.root, sound.path)), tone)
  const integrity = await request('/api/index/diagnostics/check', {})
  assert.equal(integrity.state, 'ok', JSON.stringify(integrity))
  await evaluate('document.querySelector("#index-mode").click()')
  await until(() => evaluate(`document.querySelector('#index-dialog').open &&
    [...document.querySelector('#index-library').options].some(option => option.value === ${JSON.stringify(libraryId)})`),
  'saved library in the installed viewer')
  if (phase === 'reinstall') {
    await until(() => evaluate('!document.querySelector("#index-library").disabled'), 'library picker')
    await evaluate(`{
      const picker = document.querySelector('#index-library');
      picker.value = ${JSON.stringify(libraryId)};
      picker.dispatchEvent(new Event('change'));
      document.querySelector('#index-automation').open = true;
    }`)
    await until(() => evaluate(`document.querySelector('#index-automation [data-runs]').value === ${JSON.stringify(runId)} &&
      document.querySelector('#index-automation [data-report]').textContent.length > 0`), 'saved installed workflow report')
    await evaluate('document.querySelector("#index-automation [data-report]").scrollIntoView({ block: "center" })')
    const { data } = await page.call('Page.captureScreenshot', { format: 'png' })
    await writeFile(join(root, 'reinstalled.png'), Buffer.from(data, 'base64'), { flag: 'wx' })
  }
})

assert.deepEqual(await readFile(pak), sourcePak)
assert.deepEqual(await readFile(bundle), await readFile(sourceBundle))
assert.equal(await readFile(join(source, 'StylizedPine.obj'), 'utf8'), sourceModel)
console.log('Installed desktop phase passed: ' + phase)
