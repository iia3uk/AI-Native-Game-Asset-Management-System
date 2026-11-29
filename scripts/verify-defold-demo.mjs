import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { checker, model, tone } from '../examples/defold-demo/media.mjs'
import { addDemoScene } from '../examples/defold-demo/scene.mjs'
import { inspectBob } from '../core/engines/defold/bob.mjs'
import { startServer } from '../test/server-fixture.mjs'
import { verifyDefoldAutomationProfiles } from '../test/fixtures/defold-automation-profile.mjs'

const run = promisify(execFile)
const cli = fileURLToPath(new URL('./asset-viewer.mjs', import.meta.url))
const [bob, output = 'release', mode] = process.argv.slice(2)
if (!isAbsolute(bob ?? '') || (mode !== undefined && mode !== '--run')) {
  throw new Error('Usage: node scripts/verify-defold-demo.mjs <absolute path to bob.jar> [output parent] [--run]')
}
if (process.platform !== 'win32') throw new Error('The demo verifier currently targets Windows x64.')
const { stamp } = await inspectBob(bob, 'Desktop', AbortSignal.timeout(30_000))
const { version, sha1 } = stamp
const defoldTarget = { version, sha1 }
const wrongSha = sha1 === 'a'.repeat(40) ? 'b'.repeat(40) : 'a'.repeat(40)
const fallbackBob = process.env.ASSET_VIEWER_TEST_DEFOLD_FALLBACK_BOB ?? bob

await mkdir(resolve(output), { recursive: true })
const root = await mkdtemp(join(resolve(output), 'defold-demo-'))
console.log('Demo workspace', root)
const libraryRoot = join(root, 'media')
const destination = join(root, 'export')
await Promise.all([mkdir(libraryRoot), mkdir(destination)])
const panel = model(false, { external: true })
const fixture = { 'Panel.gltf': JSON.stringify(panel.document), 'Panel.bin': panel.binary,
  'Mascot.glb': model(true, { extendedSkin: true, cubicAnimation: true }), 'Checker.png': checker(), 'Tone.wav': tone(),
  'Review.obj': 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n' }
await Promise.all(Object.entries(fixture).map(([name, data]) => writeFile(join(libraryRoot, name), data)))

const builderEnvironment = { ASSET_VIEWER_DEFOLD_BOB: fallbackBob,
  ASSET_VIEWER_DEFOLD_BOBS: JSON.stringify({ [version]: bob }) }
const app = await startServer(root, builderEnvironment)
const env = { ...process.env, ASSET_VIEWER_DATA_DIR: join(root, 'data'), FAB_ASSETS_ROOT: app.fab,
  ...builderEnvironment }
let result
let automationProfiles
try {
  async function read(response) {
    const body = await response.text()
    assert.ok(response.ok, body)
    return JSON.parse(body)
  }
  const post = async (route, value) => read(await app.post(route, value))
  const { library } = await post('/api/index/libraries', { path: libraryRoot })
  await post('/api/index/libraries/' + library.id + '/scan', {})
  const { assets } = await read(await app.request('/api/index/search?library=' + library.id))
  await Promise.all([['Panel.gltf', 'defold-box'], ['Checker.png', 'defold-tiles-32x32']].map(([name, tag]) =>
    post('/api/index/assets/' + assets.find(asset => asset.name === name).id, { tags: [tag] })))
  const settings = { name: 'Defold Demo', engine: 'defold', libraryIds: [library.id] }
  const { project } = await post('/api/index/projects', { ...settings, defoldTarget: { version, sha1: wrongSha } })
  const route = '/api/index/projects/' + project.id
  const { collections: [collection] } = await read(await app.request(route))
  await post(route + '/members?collection=' + collection.id, {
    action: 'add', assetIds: assets.filter(asset => asset.ext !== 'bin').map(asset => asset.id),
  })
  const args = [cli, 'project-handoff', project.id, collection.id, '--destination', destination, '--json']
  const call = async (...options) => JSON.parse((await run(process.execPath, [...args, ...options], { env })).stdout)
  await assert.rejects(call(), /Проект нацелен на Defold/)
  assert.deepEqual(await readdir(destination), [])
  await post(route, { ...settings, defoldTarget, revision: project.revision })
  const plan = await call()
  assert.equal(plan.native.compatibility, 'bob-build-planned')
  assert.deepEqual(plan.native.target, defoldTarget)
  assert.deepEqual(plan.native.bob, stamp)
  assert.equal(plan.ready, 4, JSON.stringify(plan.entries))
  result = await call('--plan-key', plan.key)
  assert.equal(result.native.compatibility, 'bob-build-pass')
  assert.deepEqual(result.native.bob, stamp)
  assert.equal(result.native.objects.filter(item => item.skinned && item.animations).length, 1)
  const mascot = result.native.objects.find(object => object.skinned)
  assert.ok(mascot.skinWeights.vertices > 0)
  assert.equal(mascot.skinWeights.trimmedVertices, mascot.skinWeights.vertices)
  assert.ok(Math.abs(mascot.skinWeights.maxDiscardedWeight - 2 / 255) < 1e-6)
  assert.ok(mascot.limitations.includes('skin-influences-reduced'))
  assert.equal(mascot.animationSamples.tracks, 1)
  assert.ok(mascot.animationSamples.keys > 3)
  const mascotEntry = result.entries.find(entry => entry.source.id === mascot.sourceId)
  assert.deepEqual(await readFile(join(result.directory, mascotEntry.entry)), fixture['Mascot.glb'])
  assert.equal(result.native.objects.filter(item => item.collision).length, 1)
  assert.equal(result.native.objects.filter(item => item.tilesource).length, 1)
  if (result.native.profile === 'defold-gltf-pbr-v1') {
    const component = result.native.objects.find(object => object.skinned).component
    const material = await readFile(join(result.directory, component), 'utf8')
    for (const name of ['gltf_skinned.material', 'baseColorTexture', 'metallicRoughnessTexture',
      'normalTexture', 'occlusionTexture', 'emissiveTexture']) assert.ok(material.includes(name), name)
  }
  await addDemoScene(result.directory, result)
  automationProfiles = await verifyDefoldAutomationProfiles(app, root, defoldTarget, bob)
  console.log('Bob compiled the unattended Unity package workflow for HTML5 and Android with the pinned Defold build.')
} finally {
  await app.close()
}

const bobVersion = (await run('java', ['-jar', bob, '--version'], { timeout: 15_000 })).stdout.trim()
console.log(bobVersion)
const importTarget = join(root, 'editor-import')
await mkdir(importTarget)
const targetConfig = join(importTarget, 'game.project')
const settings = '[project]\ntitle = Editor Import Verification\n[input]\ngame_binding = /test.input_bindingc\n'
await writeFile(targetConfig, settings)
await writeFile(join(importTarget, 'test.input_binding'), '')
const install = async (...args) => JSON.parse((await run(process.execPath, [cli, 'defold-install',
  result.directory, '--editor-version', version, '--json', ...args], { cwd: importTarget })).stdout)
const installation = await install('--editor-sha1', sha1)
assert.equal(installation.editorCompatibility, 'same-engine-build')
assert.equal(installation.profile, result.native.profile)
const differentBuild = await install('--editor-sha1', wrongSha)
assert.equal(differentBuild.editorCompatibility, 'unverified-engine-build')
assert.equal(differentBuild.profile, 'defold-base-color-v1')
assert.equal((await install()).profile, 'defold-base-color-v1')
await assert.rejects(install('--editor-sha1', wrongSha, '--plan-key', installation.key), /Проверьте импорт снова/)
assert.deepEqual((await readdir(importTarget)).sort(), ['game.project', 'test.input_binding'])
const installed = await install('--editor-sha1', sha1, '--plan-key', installation.key)
assert.equal(installed.objects.length, 4)
assert.equal(await readFile(targetConfig, 'utf8'), settings)
const staticAsset = result.entries.find(entry => entry.source.ext === 'gltf').source.id
const importAsset = async (...args) => JSON.parse((await run(process.execPath, [cli, 'defold-import-asset', staticAsset,
  targetConfig, '--editor-version', version, '--editor-sha1', sha1, '--json', ...args], { env })).stdout)
const before = await readdir(importTarget)
const indexedPlan = await importAsset()
assert.equal(indexedPlan.compatibility, 'bob-build-planned')
assert.equal(indexedPlan.profile, result.native.profile)
assert.equal(indexedPlan.files, 3)
assert.deepEqual(await readdir(importTarget), before)
await writeFile(targetConfig, settings.replace('Editor Import Verification', 'Edited settings'))
await assert.rejects(importAsset('--plan-key', indexedPlan.key), /Проверьте импорт снова/)
assert.deepEqual(await readdir(importTarget), before)
await writeFile(targetConfig, settings)
const direct = await importAsset('--plan-key', indexedPlan.key)
assert.equal(direct.compatibility, 'bob-build-pass')
assert.equal(direct.editorCompatibility, 'same-engine-build')
assert.equal(direct.objects.length, 1)
assert.equal(await readFile(targetConfig, 'utf8'), settings)
await writeFile(targetConfig, settings + '[bootstrap]\nmain_collection = ' + direct.collection + 'c\n')
await run('java', ['-jar', bob, '--root', importTarget, '--platform', 'x86_64-win32', 'build'], { timeout: 180_000 })
console.log('Bob compiled the game object imported directly from the index and its dependencies.')
await writeFile(targetConfig, settings)
const invokeCli = async (...args) => JSON.parse((await run(process.execPath, [cli, ...args, '--json'], { env })).stdout)
const catalog = await invokeCli('defold-collections')
assert.ok(catalog.collections.some(({ id, projectId }) => id === result.collection.id && projectId === result.project.id))
const reviewId = result.entries.find(entry => entry.source.ext === 'obj').source.id
const collectionArgs = ['defold-import-collection', result.project.id, result.collection.id, targetConfig,
  '--editor-version', version, '--editor-sha1', sha1]
const beforeCollection = (await readdir(importTarget)).sort()
const collectionPlan = await invokeCli(...collectionArgs)
assert.equal(collectionPlan.compatibility, 'bob-build-planned')
assert.equal(collectionPlan.assets.length, 4)
assert.deepEqual(collectionPlan.skipped.map(item => [item.source.id, item.issue]), [[reviewId, 'convert-format']])
assert.deepEqual((await readdir(importTarget)).sort(), beforeCollection)
await invokeCli('project-members', result.project.id, result.collection.id, '--remove', reviewId)
await assert.rejects(invokeCli(...collectionArgs, '--plan-key', collectionPlan.key), /Проверьте импорт снова/)
assert.deepEqual((await readdir(importTarget)).sort(), beforeCollection)
const revised = await invokeCli(...collectionArgs)
assert.equal(revised.skipped.length, 0)
const collectionImport = await invokeCli(...collectionArgs, '--plan-key', revised.key)
assert.equal(collectionImport.compatibility, 'bob-build-pass')
assert.equal(collectionImport.editorCompatibility, 'same-engine-build')
assert.equal(collectionImport.objects.length, 4)
assert.equal(await readFile(targetConfig, 'utf8'), settings)
await writeFile(targetConfig, settings + '[bootstrap]\nmain_collection = ' + collectionImport.collection + 'c\n')
await run('java', ['-jar', bob, '--root', importTarget, '--platform', 'x86_64-win32', 'build'], { timeout: 180_000 })
console.log('Bob compiled the saved collection imported directly from the index.')
await writeFile(targetConfig, settings + '[bootstrap]\nmain_collection = ' + installed.collection + 'c\n')
await run('java', ['-jar', bob, '--root', importTarget, '--platform', 'x86_64-win32', 'build'], { timeout: 180_000 })
console.log('Bob compiled the editor-imported collection with rebased Defold resource paths.')
const bundle = join(root, 'bundle')
try {
  const { stdout, stderr } = await run('java', ['-jar', bob, '--root', result.directory, '--archive', '--variant', 'debug',
    '--platform', 'x86_64-win32', '--bundle-output', bundle, 'build', 'bundle'], { timeout: 180_000 })
  console.log(stdout.trim())
  if (stderr.trim()) console.log(stderr.trim())
} catch (error) {
  console.error(error.stdout, error.stderr)
  throw new Error('Bob build failed (' + error.code + ')')
}
const games = (await readdir(bundle, { withFileTypes: true })).filter(item => item.isDirectory())
assert.equal(games.length, 1)
const cwd = join(bundle, games[0].name)
const exe = (await readdir(cwd)).find(name => name.endsWith('.exe'))
assert.ok(exe)
console.log('Defold project', join(result.directory, 'game.project'))
console.log('Windows bundle', join(cwd, exe))
if (mode === '--run') {
  let stdout
  try {
    ({ stdout } = await run(join(cwd, exe), ['--config=asset_viewer.smoke=1'], { cwd, timeout: 20_000 }))
  } catch (error) {
    console.error(error.stdout, error.stderr)
    throw new Error('Defold runtime probe failed (' + error.code + ')')
  }
  console.log(stdout.trim())
  assert.match(stdout, /DEFOLD_ASSET_VIEWER_READY/)
  assert.doesNotMatch(stdout, /ERROR:(?:SCRIPT|RESOURCE|GAMEOBJECT|RENDER|GAMESYS)/)
}
await writeFile(join(root, 'verification.json'), JSON.stringify({ bobVersion, defoldTarget, bob: stamp, project: result.directory,
  executable: join(cwd, exe), collection: result.native.collection, runtime: mode === '--run' ? 'pass' : 'not-run',
  profile: result.native.profile, automationProfiles,
  indexedImport: { status: direct.compatibility, profile: direct.profile, resources: direct.objects, files: direct.files },
  indexedCollection: { status: collectionImport.compatibility, profile: collectionImport.profile,
    resources: collectionImport.objects, collection: collectionImport.collection },
  editorImport: { status: 'bob-build-pass', compatibility: installation.editorCompatibility,
    differentEngineBuild: differentBuild.editorCompatibility, project: targetConfig, collection: installed.collection } }, null, 2))
