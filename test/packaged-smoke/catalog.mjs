import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { startServer, testDirectory } from '../server-fixture.mjs'
import { unityEntries, writeUnityFixture } from '../fixtures/unitypackage.mjs'
import { saveFixtureVisualReport } from '../fixtures/saved-visual-report.mjs'
import { encodePngScanlines } from '../../core/files/png.mjs'

const execute = promisify(execFile)
const release = resolve(process.env.ASSET_VIEWER_TEST_PACKAGED_DIR || 'release/win-unpacked')
const executable = join(release, 'Asset Viewer.exe')
const cli = join(release, 'resources', 'app.asar', 'scripts', 'asset-viewer.mjs')
const fixtureTexture = encodePngScanlines(2, 2, Buffer.alloc(14, 0))

test('the packaged app classifies assets, searches offline and imports into Defold', { timeout: 60_000 }, async t => {
  const root = await testDirectory(t)
  const library = join(root, 'library')
  await mkdir(library)
  const source = join(library, 'StylizedPine.obj')
  const geometry = 'mtllib Pine.mtl\nv 0 0 0\nv 0 1 0\nv 1 0 0\nusemtl Pine\nf 1 2 3\n'
  await writeFile(source, geometry)
  await writeFile(join(library, 'Pine.mtl'), 'newmtl Pine\nKd 0.2 0.6 0.3\n')
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', ASSET_VIEWER_DATA_DIR: join(root, 'data') }
  const query = async (...args) => JSON.parse((await execute(executable, [cli, ...args, '--json'], { env, windowsHide: true })).stdout)
  const { id } = await query('connect', library)
  await query('scan', id)
  const { assets } = await query('search', 'найди стилизованные сосны до 1 треугольника', '--smart', '--library', id)
  assert.deepEqual(assets.map(asset => asset.name), ['StylizedPine.obj'])
  assert.ok(assets[0].classification.tags.some(tag => tag.id === 'lowpoly' && tag.source === 'analysis'))
  const group = await query('related', assets[0].id)
  assert.deepEqual(group.members.map(({ name, role, status }) => [name, role, status]), [['Pine.mtl', 'material', 'indexed']])
  assert.deepEqual(group.edges, [{ from: 'StylizedPine.obj', to: 'Pine.mtl', evidence: 'file-reference' }])
  if (env.ASSET_VIEWER_SMOKE_EMBEDDINGS === 'paraphrase-MiniLM-L3-v2') {
    const { provider, coverage } = await query('embedding-index', id)
    assert.equal(provider.remote, false)
    assert.deepEqual(coverage, { total: 2, indexed: 2 })
    const semantic = await query('search', 'An evergreen conifer for a snowy mountainside', '--semantic',
      '--library', id, '--kind', 'model')
    assert.equal(semantic.semantic.used, true)
    assert.deepEqual(semantic.assets.map(asset => asset.name), ['StylizedPine.obj'])
  }
  const copy = 'mtllib Pine.mtl\nv 3 4 5\nv 3 6 5\nv 5 4 5\nusemtl Pine\nf 3 2 1\n'
  await writeFile(join(library, 'ShiftedPine.obj'), copy)
  await query('scan', id)
  const build = await query('similarity-build', id)
  assert.deepEqual(build.results.map(job => job.status), ['completed', 'completed'])
  const preview = await query('preview', assets[0].id, '--status', '--verified')
  assert.equal(preview.status, 'available')
  let savedSummary
  if (env.ASSET_VIEWER_SMOKE_VISION === 'squeezenet-local') {
    const { provider, preview: status } = await query('vision-status', assets[0].id, '--language', 'en')
    assert.equal(provider.remote, false)
    assert.equal(status, 'available')
    const analysis = await query('vision', assets[0].id, '--language', 'en')
    assert.match(analysis.report.summary, /ImageNet/)
    savedSummary = analysis.report.summary
    assert.equal(analysis.report.model, 'squeezenet-local')
    assert.deepEqual((await query('vision-status', assets[0].id, '--language', 'en')).report, analysis.report)
  } else {
    assert.equal((await query('vision-status', assets[0].id)).report, null)
    const report = await saveFixtureVisualReport(join(env.ASSET_VIEWER_DATA_DIR, 'index.sqlite'), assets[0].id,
      { summary: 'A stylized pine silhouette.', tags: ['Pine'], suggestions: ['Use in the forest.'] })
    savedSummary = report.summary
  }
  const duplicates = await query('duplicates', '--mode', 'geometry', '--library', id)
  assert.equal(duplicates.groups[0].count, 2)
  const similar = await query('similar', assets[0].id, '--library', id)
  assert.deepEqual(similar.matches.map(match => [match.name, match.sameGeometry]), [['ShiftedPine.obj', true]])
  const incoming = join(library, 'Selected')
  await mkdir(incoming)
  await writeUnityFixture(join(incoming, 'allowed.unitypackage'),
    unityEntries('1'.repeat(32), 'Assets/selected-texture.png', fixtureTexture))
  await writeUnityFixture(join(library, 'ignored.unitypackage'),
    unityEntries('2'.repeat(32), 'Assets/ignored-texture.png', fixtureTexture))
  const destination = join(root, 'defold')
  await mkdir(destination)
  const web = await query('project-save', '--set-json', JSON.stringify({ name: 'Web export', engine: 'defold', platform: 'HTML5' }))
  await query('automation-set', id, '--set-json', JSON.stringify({ enabled: false, revision: 0, defoldDestination: destination,
    defoldProfileProject: web.id,
    settings: { formats: ['unitypackage'], packageFolder: 'Selected', maxPackageMiB: 1,
      exportFormats: 'glb', previews: false, duplicates: true } }))
  const run = await query('automation-run', id)
  assert.equal(run.phase, 'complete')
  assert.equal(run.report.duplicates.geometry, 1)
  const { jobs: workflowJobs } = await query('automation-jobs', run.id)
  assert.deepEqual(workflowJobs.filter(job => job.type === 'package-import').map(job => [job.source, job.exportFormats]),
    [['Selected/allowed.unitypackage', 'glb']])
  const [selectedTexture] = (await query('search', 'selected-texture.png')).assets
  assert.equal(selectedTexture.classification.type, 'texture')
  assert.deepEqual((await query('search', 'ignored-texture.png')).assets, [])
  const exported = run.report.defold
  assert.deepEqual(exported.issues, [])
  const [{ directory, collection, objects, compatibility, bob }] = exported.projects[0].exports
  assert.equal(exported.profile.platform, 'HTML5')
  assert.equal(exported.profile.id, web.id)
  assert.equal(objects, 1)
  assert.equal(compatibility, env.ASSET_VIEWER_DEFOLD_BOB ? 'bob-build-pass' : 'bob-not-run')
  if (bob) assert.equal(bob.platform, 'wasm-web')
  assert.match(await readFile(join(directory, collection), 'utf8'), /prototype:.*\.go"/)
  const game = join(root, 'editor-project')
  await mkdir(game)
  const config = join(game, 'game.project')
  const settings = '[project]\ntitle = Packaged editor import\n'
  await writeFile(config, settings)
  const importAsset = ['defold-import-asset', selectedTexture.id, config]
  const reviewedImport = await query(...importAsset)
  assert.deepEqual(await readdir(game), ['game.project'])
  const indexedImport = await query(...importAsset, '--plan-key', reviewedImport.key)
  assert.equal(indexedImport.objects.length, 1)
  assert.match(await readFile(join(game, indexedImport.objects[0]), 'utf8'), /component: ".*\.sprite"/)
  assert.equal(await readFile(config, 'utf8'), settings)
  const project = await query('project-save', '--set-json', JSON.stringify({
    name: 'Pine lakeside game', brief: 'Нужны сосны', engine: 'defold', platform: 'Desktop', libraryIds: [id],
    limits: { maxTriangles: 1 },
  }))
  const picked = await query('project-recommend', project.id, 'модели сосны')
  assert.ok(picked.assets.some(asset => asset.id === assets[0].id))
  const assisted = await query('project-shortlist', project.id, 'pine models\naudio qzunmatched99')
  assert.deepEqual([assisted.covered, assisted.total], [1, 2])
  assert.ok(assisted.groups[0].assets.some(asset => asset.id === assets[0].id))
  assert.deepEqual(assisted.groups[1].assets, [])
  const visualBrief = (env.ASSET_VIEWER_SMOKE_VISION === 'squeezenet-local' ? 'ImageNet' : 'silhouette') + ' models'
  const visualMatches = await query('project-shortlist', project.id, visualBrief, '--visual-reports')
  assert.deepEqual(visualMatches.groups[0].assets.map(asset => asset.id), [assets[0].id])
  assert.equal(visualMatches.groups[0].assets[0].visualEvidence.language, 'en')
  const { collections: [selection] } = await query('project', project.id)
  await query('project-members', project.id, selection.id, '--add', assets[0].id)
  const plan = await query('project-export-plan', project.id, selection.id)
  assert.deepEqual(plan.assets[0].dependencies.map(item => item.name), ['Pine.mtl'])
  assert.equal(plan.assets[0].budget, 'pass')
  assert.equal(await readFile(source, 'utf8'), geometry)
  const server = await startServer(root, { ELECTRON_RUN_AS_NODE: '1' }, {
    executable, entry: join(release, 'resources', 'app.asar', 'server.mjs'),
  })
  try {
    const { jobs } = await (await server.request('/api/index/queue?type=thumbnail&state=finished')).json()
    const visual = await server.request('/api/index/assistant/visual-report?' +
      new URLSearchParams({ asset: assets[0].id, language: 'ru', project: project.id, revision: project.revision }))
    assert.equal(visual.status, 200)
    const visualReport = await visual.json()
    assert.equal(visualReport.status, 'ready')
    assert.equal(visualReport.language, 'en')
    assert.equal(visualReport.report.summary, savedSummary)
    assert.deepEqual(new Set(jobs.map(job => job.assetName)), new Set(['StylizedPine.obj', 'ShiftedPine.obj']))
    const overview = await (await server.request('/api/index/overview')).json()
    assert.equal(overview.counts.models, 2)
    assert.ok(overview.libraries.some(library => library.id === id))
    assert.ok(overview.automation.recent.some(item => item.id === run.id))
    const modelIds = new URLSearchParams({ kind: 'model', library: id })
    const models = await (await server.request('/api/index/search?' + modelIds)).json()
    const batch = await server.post('/api/index/assets/batch', { assetIds: models.assets.map(item => item.id),
      change: { addTags: ['packaged-selection'] } })
    assert.equal(batch.status, 200)
    assert.deepEqual(await batch.json(), { changed: 2 })
    modelIds.set('q', 'packaged-selection')
    const tagged = await (await server.request('/api/index/search?' + modelIds)).json()
    assert.deepEqual(tagged.assets.map(item => item.name), ['ShiftedPine.obj', 'StylizedPine.obj'])
    const focused = await (await server.request('/api/index/queue?job=' + jobs[0].id)).json()
    assert.deepEqual(focused.jobs.map(job => job.id), [jobs[0].id])
    const status = await (await server.request('/api/index/diagnostics')).json()
    assert.deepEqual(status.decoders, { unity: 'found', unreal: 'found' })
    const check = await (await server.post('/api/index/diagnostics/check', {})).json()
    assert.equal(check.state, 'ok')
    const original = await (await server.request('/api/index/settings')).json()
    const saved = await server.post('/api/index/settings', { revision: original.revision,
      providers: { vision: { url: 'http://127.0.0.1:34/v1', model: 'packaged-test-model' } } })
    assert.equal(saved.status, 200)
    assert.equal((await saved.json()).providers.vision.saved.model, 'packaged-test-model')
    const reviewed = await server.post('/api/index/assets/' + assets[0].id, { review: 'candidate' })
    assert.equal(reviewed.status, 200)
  } finally {
    await server.close()
  }
  const preset = await query('automation-preset', id)
  assert.equal(preset.version, 1)
  assert.equal(preset.settings.packageFolder, 'Selected')
  preset.settings.imports = false
  preset.settings.previews = true
  preset.settings.assetFilter = { tag: 'packaged-selection', review: 'candidate' }
  await query('automation-set', id, '--set-json', JSON.stringify({ enabled: false, revision: 1, preset }))
  const filtered = await query('automation-run', id)
  assert.equal(filtered.phase, 'complete')
  assert.deepEqual(filtered.report.previews, { eligible: 1, indexed: 1 })
  assert.equal(filtered.report.duplicates.geometry, 0)
})
