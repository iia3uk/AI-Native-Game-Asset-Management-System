import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { AssetIndex } from '../core/index/asset-index.mjs'
import { ProcessingWorker } from '../core/processing/processing-worker.mjs'
import { encodePngScanlines } from '../core/files/png.mjs'
import { writeUnityFixture, unityEntries, fixtureModel } from './fixtures/unitypackage.mjs'
import { makePak, wavTone } from './fixtures/unreal-pak.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'
import { model } from '../examples/defold-demo/media.mjs'

const cli = fileURLToPath(new URL('../scripts/asset-viewer.mjs', import.meta.url))
const route = '/api/index/automation'
const texture = encodePngScanlines(2, 2, Buffer.alloc(14))

async function settled(read, accept, ms = 16_000) {
  const deadline = Date.now() + ms
  let value
  do {
    value = await read()
    if (accept(value)) return value
    await delay(100)
  } while (Date.now() < deadline)
  assert.fail('Automation did not reach its expected state: ' + JSON.stringify(value))
}

test('an explicit Unity editor recipe reprocesses a previously watched package and fails if the exact editor is absent',
  { timeout: 32_000 }, async t => {
    const directory = await testDirectory(t)
    const root = join(directory, 'incoming')
    await mkdir(root)
    const path = join(root, 'Art.unitypackage')
    await writeUnityFixture(path, unityEntries('7'.repeat(32), 'Assets/texture.png', texture))
    const original = await readFile(path)
    const app = await startServer(directory, { ASSET_VIEWER_DEFOLD_BOB: '' })
    try {
      const post = async (url, data, status = 200) => {
        const response = await app.post(url, data)
        const value = await response.json()
        assert.equal(response.status, status, JSON.stringify(value))
        return value
      }
      const read = async url => (await app.request(url)).json()
      const wait = async id => (await settled(() => read(route + '/' + id), ({ run }) => run?.finishedAt)).run
      const { library } = await post('/api/index/libraries', { path: root }, 201)
      const settings = { formats: ['unitypackage'], exportFormats: 'glb', previews: false, duplicates: false }
      const options = { libraryId: library.id, enabled: true, revision: 0, settings }
      const invalid = await post(route, { ...options, unityEditorVersion: 'C:/Unity.exe' }, 400)
      assert.equal(invalid.code, 'automation-unity-editor-version')
      const version = '6000.9876.0f1'
      assert.equal((await post(route + '/preset', { version: 1, settings: { ...settings, unityEditorVersion: version } }, 400)).code,
        'automation-invalid-preset')
      const first = await post(route, options)
      assert.equal((await wait(first.runs[0].id)).phase, 'complete')
      const firstJobs = await read(route + '/' + first.runs[0].id + '/jobs')
      const raw = firstJobs.jobs.find(job => job.type === 'package-import')
      assert.equal(raw.editorVersion, null)
      assert.equal(raw.status, 'completed')

      const saved = await post(route, { ...options, revision: 1, unityEditorVersion: version })
      assert.equal(saved.unityEditorVersion, version)
      assert.equal(saved.settings.unityEditorVersion, undefined)
      const start = async () => (await post(route + '/' + library.id + '/start', {}, 202)).run
      const requested = await start()
      const result = await wait(requested.id)
      assert.equal(result.phase, 'partial')
      assert.equal(result.unityEditorVersion, version)
      const currentJobs = () => read(route + '/' + result.id + '/jobs').then(({ jobs }) => jobs.filter(job => job.type === 'package-import'))
      const [failed] = await currentJobs()
      assert.notEqual(failed.id, raw.id)
      assert.equal(failed.editorVersion, version)
      assert.equal(failed.status, 'failed')
      assert.match(failed.error, new RegExp(version.replaceAll('.', '\\.')))
      const { job } = await read('/api/index/jobs/' + failed.id)
      assert.equal(job.engineMode, 'engine-assisted')
      assert.equal(job.result, null)
      await post(route + '/' + result.id + '/retry', {}, 202)
      await wait(result.id)
      const [retried] = await currentJobs()
      assert.equal(retried.id, failed.id)
      assert.equal(retried.attempts, 2)
      const repeated = await start()
      assert.equal((await wait(repeated.id)).phase, 'complete')
      assert.ok((await read(route + '/' + repeated.id + '/jobs')).jobs.every(job => job.type !== 'package-import'))
      assert.deepEqual(await readFile(path), original)
    } finally {
      await app.close()
    }
  })

test('a saved workflow stages Defold resources and reuses only verified exports after an interrupted report', { timeout: 35_000 }, async t => {
  const directory = await testDirectory(t)
  const source = join(directory, 'source')
  const destination = join(directory, 'exports')
  const game = join(directory, 'game')
  await Promise.all([mkdir(source), mkdir(destination), mkdir(join(game, 'imports'), { recursive: true })])
  const projectFile = join(game, 'game.project')
  const projectConfig = '[project]\ntitle = Protected game\n[physics]\ntype = 3D\n'
  await writeFile(projectFile, projectConfig)
  const packageFile = join(source, 'Textures.unitypackage')
  await writeUnityFixture(packageFile, [
    ...unityEntries('7'.repeat(32), 'Assets/texture.png', texture),
    ...unityEntries('8'.repeat(32), 'Assets/detail.glb', model(false)),
  ])
  const original = await readFile(packageFile)
  const noBuilder = { ASSET_VIEWER_DEFOLD_BOB: '', ASSET_VIEWER_DEFOLD_BOBS: '' }
  let app = await startServer(directory, noBuilder)
  const get = async path => {
    const response = await app.request(path)
    assert.equal(response.status, 200, await response.clone().text())
    return response.json()
  }
  const finished = id => settled(() => get(route + '/' + id), value => value.run.finishedAt).then(value => value.run)
  try {
    const { library } = await (await app.post('/api/index/libraries', { path: source })).json()
    const projects = '/api/index/projects'
    const settings = { name: 'Web game', engine: 'defold', platform: 'HTML5', limits: { maxTriangles: 1 }, defoldProject: projectFile }
    const configuredProject = await app.post(projects, settings)
    assert.equal(configuredProject.status, 201, await configuredProject.clone().text())
    const { project } = await configuredProject.json()
    const input = { libraryId: library.id, revision: 0, enabled: true, defoldDestination: destination,
      defoldProfileProject: project.id,
      settings: { formats: ['unitypackage'], exportFormats: 'glb', previews: false, duplicates: false } }
    for (const [alternate, code] of [[source, 'automation-defold-destination'], [join(game, 'imports'), 'automation-defold-game-project']]) {
      const rejected = await app.post(route, { ...input, defoldDestination: alternate })
      assert.equal(rejected.status, 400)
      assert.equal((await rejected.json()).code, code)
    }
    for (const [change, code] of [[{ defoldDestination: '' }, 'automation-defold-profile-destination'],
      [{ defoldProfileProject: 'invalid' }, 'automation-defold-profile-project']]) {
      const rejected = await app.post(route, { ...input, ...change })
      assert.equal(rejected.status, 400)
      assert.equal((await rejected.json()).code, code)
    }
    const configured = await app.post(route, input)
    assert.equal(configured.status, 200, await configured.clone().text())
    const saved = await configured.json()
    assert.equal(saved.defoldDestination, destination)
    assert.equal(JSON.stringify(saved.settings).includes(destination), false)
    assert.equal(saved.defoldProfile.platform, 'HTML5')
    assert.deepEqual(saved.defoldProfile.limits, { maxTriangles: 1, maxTextureEdge: 2048 })
    assert.equal(saved.defoldProfile.physics, '3D')
    assert.equal(JSON.stringify(saved.defoldProfile).includes(projectFile), false)
    const { id } = saved.runs[0]
    const first = await finished(id)
    assert.equal(first.phase, 'complete', JSON.stringify(first))
    const [output] = first.report.defold.projects[0].exports
    assert.equal(output.objects, 1)
    assert.equal(output.skipped, 1)
    assert.equal(output.reused, false)
    const manifest = JSON.parse(await readFile(join(output.directory, 'asset-viewer-handoff.json'), 'utf8'))
    assert.equal(manifest.project.platform, 'HTML5')
    assert.equal(manifest.native.texturePreset, 'html5')
    assert.equal(manifest.native.physics, '3D')
    assert.equal(manifest.entries.find(entry => entry.source.ext === 'glb').issue, 'budget-fail')
    assert.deepEqual(manifest.native.automationProfile, saved.defoldProfile)
    assert.deepEqual(first.report.defold.profile, saved.defoldProfile)
    const updated = await app.post(projects + '/' + project.id, { ...settings, platform: 'Mobile', revision: project.revision })
    assert.equal(updated.status, 200, await updated.clone().text())
    const relative = output.collection
    const asset = join(output.directory, relative)
    const contents = await readFile(asset, 'utf8')
    const [wrapper] = await readdir(destination)
    assert.match(wrapper, /^AssetViewer-defold-[a-f\d]{64}$/)
    assert.match(contents, /prototype:/)

    // Reproduce a stop after the atomic rename and before the worker records its result.
    await app.close()
    const stale = join(destination, '.asset-viewer-project-TeSt01')
    await mkdir(stale)
    await writeFile(join(stale, 'temporary.bin'), 'part of the stopped export')
    const { dev, ino } = await stat(stale)
    const db = new DatabaseSync(join(directory, 'data', 'index.sqlite'))
    try {
      db.prepare("UPDATE automation_runs SET phase = 'report', finished_at = NULL, report = ? WHERE id = ?")
        .run(JSON.stringify({ defoldAction: { owner: 'expired-worker', lease: Date.now() - 1, stages: [{ path: stale, dev, ino }] } }), id)
    } finally { db.close() }
    app = await startServer(directory, noBuilder)
    const resumed = await finished(id)
    assert.equal(resumed.phase, 'complete', JSON.stringify(resumed))
    assert.deepEqual(resumed.defoldProfile, saved.defoldProfile)
    const [reused] = resumed.report.defold.projects[0].exports
    assert.equal(reused.directory, output.directory)
    assert.equal(reused.reused, true)
    assert.deepEqual(await readdir(destination), [wrapper])

    await writeFile(asset, '# changed by owner')
    await app.close()
    const interrupted = new DatabaseSync(join(directory, 'data', 'index.sqlite'))
    try {
      interrupted.prepare("UPDATE automation_runs SET phase = 'report', finished_at = NULL, report = ? WHERE id = ?")
        .run(JSON.stringify({ defoldAction: {} }), id)
    } finally { interrupted.close() }
    app = await startServer(directory, noBuilder)
    const partial = await finished(id)
    assert.equal(partial.phase, 'partial')
    assert.match(partial.report.defold.issues[0].error, /экспорт изменился/)
    assert.equal(await readFile(asset, 'utf8'), '# changed by owner')
    await writeFile(asset, contents)
    assert.equal((await app.post(route + '/' + id + '/retry', {})).status, 202)
    const retried = await finished(id)
    assert.equal(retried.phase, 'complete')
    assert.equal(retried.report.defold.projects[0].exports[0].reused, true)
    assert.deepEqual(await readdir(destination), [wrapper])
    assert.deepEqual(await readFile(packageFile), original)
    assert.equal(await readFile(projectFile, 'utf8'), projectConfig)
    const pinned = await app.post(projects + '/' + project.id, { ...settings, platform: 'Mobile', revision: project.revision + 1,
      defoldTarget: { version: '1.14.1' } })
    assert.equal(pinned.status, 200, await pinned.clone().text())
    const fresh = await app.post(route, { ...input, enabled: false, revision: saved.revision })
    assert.equal(fresh.status, 200, await fresh.clone().text())
    await writeUnityFixture(join(source, 'New.unitypackage'), unityEntries('9'.repeat(32), 'Assets/New.png', texture))
    const started = await app.post(route + '/' + library.id + '/start', {})
    assert.equal(started.status, 202)
    const failed = await finished((await started.json()).run.id)
    assert.equal(failed.phase, 'partial')
    assert.equal(failed.report.defold.profile.platform, 'Mobile')
    assert.ok(failed.report.defold.issues.some(issue => issue.code === 'automation-defold-builder-missing'))
    assert.deepEqual(await readdir(destination), [wrapper])
  } finally { await app.close() }
})

test('a change rule resumes after restart, imports a scoped package and prepares reports for its source and output', { timeout: 100_000 }, async t => {
  const directory = await testDirectory(t)
  const root = join(directory, 'incoming')
  const selected = join(root, 'Selected', 'Nested')
  const sibling = join(root, 'Selected-old')
  await Promise.all([mkdir(selected, { recursive: true }), mkdir(sibling, { recursive: true })])
  const source = join(selected, 'drop.unitypackage')
  await writeUnityFixture(source, unityEntries('1'.repeat(32), 'Assets/imported.png', texture))
  const original = await readFile(source)
  await writeUnityFixture(join(sibling, 'unselected.unitypackage'), unityEntries('2'.repeat(32), 'Assets/unselected.png', texture))
  await writeUnityFixture(join(selected, 'oversized.unitypackage'),
    unityEntries('3'.repeat(32), 'Assets/oversized.png', randomBytes(1024 ** 2 + 1)))
  const unreal = makePak([{ path: 'Audio/automation-tone.wav', content: wavTone() }])
  const pak = join(root, 'Selected', 'Unreal.pak')
  await writeFile(pak, unreal)
  await Promise.all(['copy-a.obj', 'copy-b.obj'].map(name => writeFile(join(root, name), fixtureModel)))

  let app = await startServer(directory)
  const request = async path => {
    const response = await app.request(path)
    assert.equal(response.status, 200, await response.clone().text())
    return response.json()
  }
  try {
    const { library } = await (await app.post('/api/index/libraries', { path: root })).json()
    const status = () => request(route + '?library=' + library.id)
    const importsPak = process.env.ASSET_VIEWER_TEST_CUE4PARSE === '1'
    const expectedImports = [['Selected/Nested/drop.unitypackage', 'unitypackage', 'glb']]
    if (importsPak) expectedImports.push(['Selected/Unreal.pak', 'unreal-pak', 'glb'])
    const input = { libraryId: library.id, enabled: true, revision: 0,
      settings: { trigger: 'change', formats: expectedImports.map(([, format]) => format), previews: true, duplicates: true,
        packageFolder: 'Selected/', maxPackageMiB: 1, exportFormats: 'glb' } }
    assert.equal((await app.post(route, input, { Origin: 'https://example.invalid' })).status, 403)
    assert.equal((await app.post(route, { ...input, settings: { formats: ['anything'] } })).status, 400)
    assert.equal((await app.post(route, { ...input, settings: { packageFolder: 'Selected/../other' } })).status, 400)
    const configured = await app.post(route, input)
    assert.equal(configured.status, 200, await configured.clone().text())
    const { runs: [initial] } = await configured.json()
    assert.equal(initial.phase, 'scan')
    assert.equal(initial.settings.packageFolder, 'Selected')
    assert.equal((await app.post(route, input)).status, 409)
    await app.close()
    app = await startServer(directory)

    const ready = await settled(() => request(route + '/' + initial.id), result => result.run.finishedAt, 60_000)
    const { jobs } = await request(route + '/' + initial.id + '/jobs')
    assert.equal(ready.run.phase, 'complete', JSON.stringify({ run: ready.run, failed: jobs.filter(job => job.error) }))
    assert.ok(ready.run.report.duplicates.bytes >= 1)
    assert.equal(ready.run.report.duplicates.geometry, 1)
    assert.ok(ready.run.report.duplicates.visual >= 1)
    assert.ok(ready.run.report.previews.eligible >= 3)
    assert.equal(ready.run.report.previews.indexed, ready.run.report.previews.eligible)
    assert.equal(ready.run.report.libraries, 1 + expectedImports.length)
    const imports = jobs.filter(job => job.type === 'package-import')
    assert.deepEqual(imports.map(job => [job.source, job.format, job.exportFormats]).sort(), expectedImports)
    assert.equal(jobs.filter(job => job.type === 'thumbnail').length, ready.run.report.previews.indexed)
    assert.ok(jobs.every(job => job.status === 'completed'))
    const { assets: [imported] } = await request('/api/index/search?q=imported.png')
    assert.equal(imported.classification.type, 'texture')
    assert.notEqual(imported.libraryId, library.id)
    const { assets: audio } = await request('/api/index/search?q=automation-tone.wav')
    assert.deepEqual(audio.map(asset => asset.classification.type), importsPak ? ['audio'] : [])
    assert.deepEqual((await request('/api/index/search?q=unselected.png')).assets, [])
    assert.deepEqual((await request('/api/index/search?q=oversized.png')).assets, [])
    assert.deepEqual(await readFile(pak), unreal)
    assert.deepEqual(await readFile(source), original)
    const forbidden = await app.post(route, { ...input, revision: 0, libraryId: imported.libraryId })
    assert.equal(forbidden.status, 400)
    const cliStatus = await promisify(execFile)(process.execPath, [cli, 'automation-status', library.id, '--json'],
      { windowsHide: true, env: { ...process.env, ASSET_VIEWER_DATA_DIR: join(directory, 'data') } })
    assert.equal(JSON.parse(cliStatus.stdout).runs[0].id, initial.id)
    const destination = join(directory, 'defold-export')
    await mkdir(destination)
    const { stdout } = await promisify(execFile)(process.execPath,
      [cli, 'automation-defold', initial.id, '--destination', destination, '--json'], {
        windowsHide: true, env: { ...process.env, ASSET_VIEWER_DATA_DIR: join(directory, 'data'),
          ASSET_VIEWER_DEFOLD_BOB: '' },
      })
    const defold = JSON.parse(stdout)
    assert.deepEqual(defold.issues, [])
    assert.equal(defold.projects.length, expectedImports.length)
    for (const project of defold.projects) {
      assert.equal(project.exports[0].objects, 1)
      assert.ok((await readFile(join(project.exports[0].directory, project.exports[0].collection), 'utf8')).includes('prototype:'))
    }

    await writeFile(join(root, 'new-during-watch.obj'), '# new file\n' + fixtureModel)
    const next = await settled(status, result => result.runs[0]?.trigger === 'change' && result.runs[0]?.finishedAt)
    assert.equal(next.runs[0].phase, 'complete')
    assert.equal(next.runs[0].report.scan.added, 1)
    assert.equal(next.runs[0].report.jobs.some(job => job.type === 'package-import'), false)
    assert.deepEqual(await readFile(source), original)
  } finally {
    await app.close()
  }
})

test('automation presets reuse scoped metadata filters across libraries and preserve a run snapshot', { timeout: 30_000 }, async t => {
  const directory = await testDirectory(t)
  const first = join(directory, 'forest')
  const second = join(directory, 'village')
  await Promise.all([mkdir(first), mkdir(second)])
  const outside = fixtureModel.replace('v 1 0 0', 'v 2 0 0')
  const files = new Map([
    ['MatchA.obj', fixtureModel], ['MatchB.obj', fixtureModel],
    ['WrongCategory.obj', outside], ['WrongTag.obj', outside], ['WrongReview.obj', outside],
  ])
  await Promise.all([...files].map(([name, data]) => writeFile(join(first, name), data)))
  await writeFile(join(second, 'MatchOther.obj'), fixtureModel)
  const app = await startServer(directory)
  try {
    async function read(path, status = 200) {
      const response = await app.request(path)
      assert.equal(response.status, status, await response.clone().text())
      return response.json()
    }
    async function write(path, input, status = 200, headers) {
      const response = await app.post(path, input, headers)
      assert.equal(response.status, status, await response.clone().text())
      return response.json()
    }
    const connect = async root => {
      const { library } = await write('/api/index/libraries', { path: root }, 201)
      await write('/api/index/libraries/' + library.id + '/scan', {})
      return library.id
    }
    const forest = await connect(first)
    const village = await connect(second)
    const { assets } = await read('/api/index/search')
    for (const asset of assets) {
      await write('/api/index/assets/' + asset.id, {
        category: asset.name === 'WrongCategory.obj' ? 'Деревня' : 'Лес',
        tags: [asset.name === 'WrongTag.obj' ? 'не готово' : 'готово'],
        review: asset.name === 'WrongReview.obj' ? 'later' : 'candidate',
      })
    }
    const assetFilter = { category: 'Лес', tag: 'готово', review: 'candidate' }
    const input = { version: 1, settings: { trigger: 'interval', intervalMinutes: 90,
      imports: false, kind: 'model', assetFilter } }
    const normalizer = route + '/preset'
    await write(normalizer, input, 403, { Origin: 'https://example.invalid' })
    assert.equal((await write(normalizer, { ...input, version: 2 }, 400)).code, 'automation-invalid-preset')
    await write(normalizer, { ...input, enabled: true }, 400)
    await write(normalizer, { ...input, settings: { assetFilter: { review: '' } } }, 400)
    assert.equal((await write(normalizer, { ...input, settings: { assetFilter: { tag: 'x'.repeat(61) } } }, 400)).code,
      'automation-invalid-filter-text')
    const preset = await write(normalizer, input)
    assert.deepEqual(preset.settings.assetFilter, assetFilter)
    assert.deepEqual((await read(route + '?library=' + forest)).runs, [])
    await write(route, { libraryId: forest, enabled: false, revision: 0, settings: {}, preset }, 400)
    await write(route, { libraryId: forest, enabled: false, revision: 0, preset })
    const { stdout } = await promisify(execFile)(process.execPath, [cli, 'automation-preset', forest, '--json'],
      { windowsHide: true, env: { ...process.env, ASSET_VIEWER_DATA_DIR: join(directory, 'data') } })
    assert.deepEqual(JSON.parse(stdout), preset)
    const copied = await write(route, { libraryId: village, enabled: false, revision: 0, preset: JSON.parse(stdout) })
    assert.equal(copied.enabled, false)
    assert.deepEqual(copied.runs, [])
    assert.equal(copied.nextAt, null)
    const { run: original } = await write(route + '/' + forest + '/start', {}, 202)
    await write(route, { libraryId: forest, enabled: false, revision: 1,
      settings: { ...preset.settings, assetFilter: { category: 'Другая' } } })
    const { run: secondRun } = await write(route + '/' + village + '/start', {}, 202)

    for (const [run, names, duplicates] of [[original, ['MatchA.obj', 'MatchB.obj'], 1], [secondRun, ['MatchOther.obj'], 0]]) {
      const { run: settledRun } = await settled(() => read(route + '/' + run.id), result => result.run.finishedAt)
      assert.equal(settledRun.phase, 'complete', JSON.stringify(settledRun))
      assert.deepEqual(settledRun.settings.assetFilter, assetFilter)
      assert.deepEqual(settledRun.report.previews, { eligible: names.length, indexed: names.length })
      assert.deepEqual(settledRun.report.duplicates, { bytes: duplicates, geometry: duplicates, visual: duplicates })
      const { jobs } = await read(route + '/' + run.id + '/jobs')
      assert.deepEqual(jobs.filter(job => job.type === 'thumbnail').map(job => job.assetName).sort(), names)
    }
    assert.deepEqual(await Promise.all([...files.keys()].map(name => readFile(join(first, name), 'utf8'))), [...files.values()])
  } finally { await app.close() }
})

test('standalone Unity companion changes start a new run and count toward the package limit', async t => {
  const directory = await testDirectory(t)
  const source = Buffer.alloc(128)
  source.writeUInt32BE(22, 8)
  source.writeUInt32BE(24, 20)
  source.writeBigUInt64BE(128n, 24)
  source.writeBigUInt64BE(80n, 32)
  source.write('6000.3.10f1', 48, 'ascii')
  const main = join(directory, 'level.assets')
  const companion = main + '.resS'
  await writeFile(main, source)
  await writeFile(companion, Buffer.alloc(1024 ** 2))
  const index = await AssetIndex.open(':memory:')
  const worker = new ProcessingWorker(index, { pollMs: 10 })
  try {
    const { id } = await index.connect(directory)
    const { runs: [initial] } = index.automations.save(id, { enabled: true, revision: 0, settings: {
      formats: ['unity-serialized'], maxPackageMiB: 1, exportFormats: 'glb', previews: false, duplicates: false,
    } })
    index.automations.tick()
    const originalScan = index.automations.get(initial.id).scanJobId
    assert.equal((await worker.wait(originalScan, AbortSignal.timeout(5000))).status, 'completed')
    for (let i = 0; i < 5; i++) index.automations.tick()
    assert.equal(index.automations.get(initial.id).phase, 'complete')
    assert.deepEqual(index.jobs.list({ type: 'package-import' }), [])

    await writeFile(companion, Buffer.from('changed companion'))
    const job = index.jobs.enqueue(id)
    const finished = await worker.wait(job.id, AbortSignal.timeout(5000))
    assert.equal(finished.result.assets, 1)
    assert.equal(finished.result.changed, 0)
    assert.equal(finished.result.packageSourcesChanged, 1)
    index.automations.tick()
    const [change] = index.automations.status(id).runs
    assert.equal(change.trigger, 'change')
    assert.equal(change.scanJobId, job.id)
    index.automations.tick()
    const [pending] = index.jobs.list({ type: 'package-import' })
    assert.deepEqual(pending.exportFormats, ['glb'])
    assert.equal(pending.packageName, 'level.assets')
    assert.deepEqual(await readFile(main), source)
  } finally {
    await worker.stop()
    await index.close()
  }
})

test('an active run retains its conditions and adopts only matching legacy watch jobs', async t => {
  const root = await testDirectory(t)
  for (const name of ['selected', 'elsewhere']) {
    const folder = join(root, name)
    await mkdir(folder)
    await writeUnityFixture(join(folder, name + '.unitypackage'))
  }
  const index = await AssetIndex.open(':memory:')
  const worker = new ProcessingWorker(index, { pollMs: 10 })
  try {
    const { id } = await index.connect(root)
    index.setPackageWatching(id, true, [], 'unitypackage')
    const settings = { formats: ['unitypackage'], previews: false, packageFolder: 'selected' }
    const { runs: [initial] } = index.automations.save(id, { enabled: true, revision: 0, settings })
    index.automations.save(id, { enabled: true, revision: 1,
      settings: { ...settings, packageFolder: 'elsewhere', exportFormats: 'glb' } })
    const scan = async run => {
      index.automations.tick()
      const { scanJobId } = index.automations.get(run.id)
      assert.equal((await worker.wait(scanJobId, AbortSignal.timeout(5000))).status, 'completed')
    }
    await scan(initial)
    assert.equal(index.jobs.refillWatchedImports([]), 2)
    index.automations.tick()
    index.automations.tick()
    const linked = run => index.automations.jobs(run.id).jobs.filter(job => job.type === 'package-import')
    assert.deepEqual(linked(initial).map(job => [job.source, job.exportFormats]),
      [['selected/selected.unitypackage', 'fbx,glb']])
    assert.equal(index.automations.get(initial.id).phase, 'import')
    index.automations.cancel(initial.id)
    const latest = index.automations.start(id)
    await scan(latest)
    for (let i = 0; i < 5; i++) index.automations.tick()
    assert.deepEqual(linked(latest), [])
    assert.equal(index.automations.get(latest.id).phase, 'complete')
    assert.equal(index.jobs.list({ type: 'package-import' }).length, 2)
  } finally {
    await worker.stop()
    await index.close()
  }
})

test('a persisted interval coalesces downtime and an explicit retry keeps the same job identity', async t => {
  const directory = await testDirectory(t)
  const root = join(directory, 'library')
  const database = join(directory, 'data', 'index.sqlite')
  await mkdir(root)
  await writeFile(join(root, 'bad.obj'), 'no mesh')
  let index = await AssetIndex.open(database)
  const { id } = await index.connect(root)
  const unrelated = await index.connect(directory)
  const unrelatedJob = index.jobs.enqueue(unrelated.id, { priority: 10 })
  const time = Date.now()
  const options = { enabled: true, revision: 0,
    settings: { trigger: 'interval', intervalMinutes: 1, previews: true, kind: 'model' } }
  const { runs: [initial] } = index.automations.save(id, options, [], time)
  index.automations.tick([], time)
  const jobId = index.automations.get(initial.id).scanJobId
  await index.close()

  const old = new DatabaseSync(database)
  try {
    for (const table of ['automation_rules', 'automation_runs']) {
      old.exec(`UPDATE ${table} SET settings = json_remove(settings, '$.packageFolder', '$.maxPackageMiB', '$.imports', '$.exportFormats')`)
    }
  } finally {
    old.close()
  }
  index = await AssetIndex.open(database)
  const raw = new DatabaseSync(database)
  let scanWorker
  try {
    assert.equal(index.automations.get(initial.id).scanJobId, jobId)
    assert.equal(index.automations.get(initial.id).settings.imports, true)
    assert.equal(index.automations.status(id).settings.exportFormats, 'fbx,glb')
    assert.equal(index.jobs.claim('lost-process', 'scan', jobId).id, jobId)
    raw.prepare('UPDATE processing_jobs SET lease_until = 0 WHERE id = ?').run(jobId)
    assert.equal(index.jobs.claim('reconcile', 'scan', jobId), null)
    const competing = index.jobs.enqueue(id)
    index.automations.tick([], time)
    assert.equal(index.automations.get(initial.id).phase, 'scan')
    assert.equal(index.jobs.get(jobId).status, 'interrupted')
    const reconciler = new ProcessingWorker(index, { targetId: competing.id, pollMs: 10 })
    try {
      const resolved = await reconciler.wait(competing.id, AbortSignal.timeout(5000))
      assert.equal(resolved.status, 'completed', resolved.error)
    } finally {
      await reconciler.stop()
    }
    scanWorker = new ProcessingWorker(index, { automationRunId: initial.id, pollMs: 10 })
    const clock = time + 3 * 60_000
    const run = async runId => settled(() => {
      index.automations.tick([], clock)
      return index.automations.get(runId)
    }, value => value.phase === 'preview' && index.jobs.list({ type: 'thumbnail' }).some(job => job.status === 'pending'))
    await run(initial.id)
    assert.equal(index.jobs.get(jobId).attempts, 2)
    assert.equal(index.jobs.get(jobId).automation, true)
    assert.equal(index.jobs.get(unrelatedJob.id).status, 'pending')
    const preview = index.jobs.claim('fixture-thumb', 'thumbnail')
    index.jobs.finish(preview.id, 'fixture-thumb', { status: 'failed', progress: 0, error: 'Fixture rendering failed.' })
    for (let step = 0; step < 4; step++) index.automations.tick([], time)
    assert.equal(index.automations.get(initial.id).phase, 'partial')
    index.automations.retry(initial.id, time)
    assert.equal(index.jobs.claim('fixture-retry', 'thumbnail').id, preview.id)
    index.jobs.finish(preview.id, 'fixture-retry', { status: 'failed', progress: 0, error: 'Fixture rendering failed again.' })
    for (let step = 0; step < 4; step++) index.automations.tick([], time)
    assert.equal(index.automations.get(initial.id).phase, 'partial')
    assert.equal(index.jobs.get(preview.id).attempts, 2)

    index.automations.tick([], clock)
    const { nextAt, runs: [scheduled, previous, ...others] } = index.automations.status(id)
    assert.equal(scheduled.trigger, 'interval')
    assert.equal(previous.id, initial.id)
    assert.deepEqual(others, [])
    assert.equal(Date.parse(nextAt), clock + 60_000)
    assert.equal(index.automations.cancel(scheduled.id, clock).phase, 'cancelled')
    index.automations.tick([], clock)
    assert.equal(index.automations.status(id).runs.length, 2)
  } finally {
    raw.close()
    await scanWorker?.stop()
    await index.close()
  }
})
