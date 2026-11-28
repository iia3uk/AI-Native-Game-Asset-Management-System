import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { cleanupEligibility } from '../core/packages/cleanup/candidates.mjs'
import { recoverCleanupOperations, runCleanupOperation } from '../core/packages/cleanup/journal.mjs'
import { planPackageCleanup, trashPackageSources } from '../core/packages/cleanup/plan.mjs'
import { packageManifestPage } from '../core/packages/manifest-page.mjs'
import { prepareFolderRun } from '../core/packages/folder-processing/source.mjs'
import { migrateCleanupPreferences } from '../desktop/package-cleanup/preferences.mjs'
import { sourceWave, ue4SourceFixture } from './fixtures/unreal-source-media.mjs'
import { writeUnityFixture } from './fixtures/unitypackage.mjs'
import { testDirectory } from './server-fixture.mjs'

const cli = fileURLToPath(new URL('../scripts/asset-viewer.mjs', import.meta.url))
const execute = promisify(execFile)
const converted = ue4SourceFixture('SoundWave', sourceWave())
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

async function imported(root, source) {
  const data = join(root, 'data')
  const { stdout } = await execute(process.execPath, [cli, 'package-import', source, '--json'],
    { env: { ...process.env, ASSET_VIEWER_DATA_DIR: data }, windowsHide: true })
  const { job, scan } = JSON.parse(stdout)
  assert.equal(job.status, 'completed')
  assert.equal(scan.status, 'completed')
  return { data, imports: join(data, 'imports'), protectedRoots: [data], job, source, signal: AbortSignal.timeout(30_000) }
}

async function looseFixture(root, names = ['Step.uasset']) {
  const pack = join(root, 'Unreal pack')
  await mkdir(pack)
  await Promise.all(names.map(name => writeFile(join(pack, name), converted)))
  return pack
}

test('cleanup revalidates both original bytes and exports and preserves a separate native copy', async t => {
  const root = await testDirectory(t)
  const pack = await looseFixture(root)
  const source = join(pack, 'Step.uasset')
  const input = await imported(root, pack)
  const plan = await planPackageCleanup(input)
  assert.equal(plan.eligibility, 'eligible-for-trash')
  assert.deepEqual(plan.files.map(file => basename(file.original.path)), ['Step.uasset'])
  assert.equal((await planPackageCleanup({ ...input, protectedRoots: [pack] })).eligibility, 'protected')
  const pending = []
  const recycled = join(root, 'recycled.uasset')
  const trash = path => { pending.push(path); return rename(path, recycled) }
  const output = join(plan.output, 'Audio/Step.wav')
  const refused = { moved: 0, skipped: 1, bytes: 0 }
  await writeFile(output, 'broken output')
  assert.deepEqual(await trashPackageSources(plan, trash, input.signal), refused)
  assert.deepEqual((await planPackageCleanup(input)).files, [])
  await writeFile(output, sourceWave())
  const verified = await planPackageCleanup(input)
  await writeFile(source, Buffer.alloc(converted.length))
  assert.deepEqual(await trashPackageSources(verified, trash, input.signal), refused)
  await writeFile(source, converted)
  const copy = join(plan.output, 'Source/Content/Step.uasset')
  await writeFile(copy, 'broken copy')
  assert.deepEqual((await planPackageCleanup(input)).files, [])
  assert.deepEqual(pending, [])
  await writeFile(copy, converted)
  assert.deepEqual(await trashPackageSources(await planPackageCleanup(input), trash, input.signal),
    { moved: 1, skipped: 0, bytes: converted.length })
  assert.deepEqual(await readFile(recycled), converted)
  assert.deepEqual(await readFile(copy), converted)
})

test('a partial package or unverified dependencies keep originals out of a cleanup plan', async t => {
  const root = await testDirectory(t)
  const pack = await looseFixture(root)
  await writeFile(join(pack, 'Broken.uasset'), ue4SourceFixture('SoundWave', Buffer.alloc(12)))
  const input = await imported(root, pack)
  assert.equal((await planPackageCleanup(input)).eligibility, 'partial')
  assert.deepEqual((await planPackageCleanup(input)).files, [])
  const deps = join(input.job.result.directory, 'dependencies.json')
  await writeFile(deps, '{"dependencies":[]}')
  assert.equal((await planPackageCleanup(input)).eligibility, 'dependencies-missing')
  assert.equal(cleanupEligibility('unreal-content', [{ status: 'converted', output: 'example' }],
    [{ status: 'missing', path: '/Game/Missing' }]), 'dependencies-missing')
  for (const name of ['Step.uasset', 'Broken.uasset']) assert.ok((await readFile(join(pack, name))).length)
})

test('new project descriptors, native sidecars and directory replacement invalidate a previous plan', async t => {
  const root = await testDirectory(t)
  const pack = await looseFixture(root)
  const source = join(pack, 'Step.uasset')
  const input = await imported(root, source)
  const plan = await planPackageCleanup(input)
  assert.equal(plan.files.length, 1)
  let called = 0
  const verify = () => trashPackageSources(plan, async () => { called++ }, input.signal)
  await writeFile(join(root, 'Active.uproject'), '{"FileVersion":3}')
  assert.equal((await planPackageCleanup(input)).eligibility, 'protected')
  assert.equal((await verify()).skipped, 1)
  const renamed = join(root, 'Active.original')
  await rename(join(root, 'Active.uproject'), renamed)
  await writeFile(join(pack, 'Step.uexp'), 'new companion')
  assert.equal((await verify()).skipped, 1)
  await rename(join(pack, 'Step.uexp'), join(pack, 'Saved.companion'))
  const saved = join(root, 'Original directory')
  await rename(pack, saved)
  await mkdir(pack)
  await writeFile(source, converted)
  assert.equal((await verify()).skipped, 1)
  assert.equal(called, 0)
  assert.deepEqual(await readFile(source), converted)
  assert.deepEqual(await readFile(join(saved, 'Step.uasset')), converted)
})

test('converted Unity archive payloads do not authorize moving the archive', async t => {
  const root = await testDirectory(t)
  const archive = await writeUnityFixture(join(root, 'Unity Fixture.unitypackage'))
  const input = await imported(root, archive)
  const plan = await planPackageCleanup(input)
  assert.equal(plan.engine, 'unity')
  assert.equal(plan.eligibility, 'requires-archive')
  assert.deepEqual(plan.files, [])
  assert.equal(cleanupEligibility('unity-project', [], []), 'protected')
  assert.equal(cleanupEligibility('unreal-project', [], []), 'protected')
  assert.ok((await readFile(archive)).length > 0)
})

test('the cleanup journal persists confirmation, partial errors and an interrupted file', async t => {
  let db
  t.after(() => db?.close())
  const root = await testDirectory(t)
  const input = await imported(root, await looseFixture(root, ['First.uasset', 'Second.uasset']))
  const plan = await planPackageCleanup(input)
  assert.equal(plan.files.length, 2)
  db = new DatabaseSync(join(input.data, 'index.sqlite'))
  const read = id => db.prepare('SELECT * FROM package_cleanup_operations WHERE id = ?').get(id)
  const cancelled = await runCleanupOperation(db, plan, {
    signal: input.signal, confirm: async () => false, trash: () => assert.fail('Cancellation must leave files in place'),
  })
  assert.equal(read(cancelled.operationId).state, 'cancelled')
  assert.equal(read(cancelled.operationId).confirmed_at, null)
  let attempted = 0
  const partial = await runCleanupOperation(db, plan, {
    signal: input.signal, confirm: async () => true, async trash(path) {
      const latest = db.prepare("SELECT * FROM package_cleanup_operations WHERE state = 'executing'").get()
      assert.ok(latest.confirmed_at)
      assert.equal(latest.in_flight, path)
      if (attempted++) throw new Error('System recycle error fixture')
      await rename(path, join(root, 'recycled.uasset'))
    },
  })
  assert.deepEqual([partial.status, partial.moved, partial.skipped], ['partially-completed', 1, 1])
  assert.equal(read(partial.operationId).in_flight, null)
  assert.ok(read(partial.operationId).finished_at)
  const remaining = plan.files[1].original.path
  assert.deepEqual(await readFile(remaining), converted)
  db.prepare(`INSERT INTO package_cleanup_operations (id, engine, state, sources, planned_at, in_flight)
    VALUES ('crashed', 'unreal', 'executing', '[]', ?, ?)`).run(new Date().toISOString(), remaining)
  recoverCleanupOperations(db)
  const crashed = read('crashed')
  assert.deepEqual([crashed.state, crashed.interrupted, crashed.in_flight], ['partially-completed', 1, remaining])
})

test('legacy opt-outs and compact parameters cannot authorize removing native copies', async t => {
  const root = await testDirectory(t)
  const preferences = join(root, 'package-cleanup.json')
  await writeFile(preferences, '{"unity":true,"unreal":true}')
  await migrateCleanupPreferences(root)
  assert.deepEqual(JSON.parse(await readFile(preferences, 'utf8')), { version: 2, requireConfirmation: true })
  await assert.rejects(prepareFolderRun({ path: root, compact: true }, [], []), /Удаление служебных копий недоступно/)
  const input = await imported(root, await looseFixture(root))
  const output = input.job.result.directory
  const existing = (await packageManifestPage(input.imports, input.job, 0, 10)).assets[0]
  await writeFile(join(output, 'retired-sources.json'),
    JSON.stringify({ version: 1, files: [[existing.output, hash(converted)]] }))
  assert.equal((await packageManifestPage(input.imports, input.job, 0, 10)).assets[0].output, existing.output)
  await rename(join(output, existing.output), join(root, 'previously-retired.uasset'))
  const retired = (await packageManifestPage(input.imports, input.job, 0, 10)).assets[0]
  assert.equal(retired.sourceRetired, true)
  assert.equal(retired.output, null)
  assert.deepEqual((await planPackageCleanup(input)).files, [])
})
