import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { testDirectory } from './server-fixture.mjs'
import { writeIoStoreFixture } from './fixtures/unreal-iostore.mjs'
import { zenCollisionFixture } from './fixtures/unreal-zen-collision.mjs'
import { buildCollisionFixture } from './fixtures/unity-bundle/project.mjs'
import { locateUnityBridge } from '../core/engines/unity/bridge/run.mjs'
import { cookedStaticMesh } from './fixtures/unreal-cooked-static-mesh.mjs'
import { makePak } from './fixtures/unreal-pak.mjs'

const run = promisify(execFile)
const bob = process.env.ASSET_VIEWER_DEFOLD_BOB

function probe(rays) {
  const shapes = rays.map(ray => '    {' + ray.map(value => JSON.stringify(value)).join(', ') + '}').join(',\n')
  return `local group = { hash("asset") }
local shapes = {
${shapes}
}

function init()
    timer.delay(0.2, false, function()
        for _, point in ipairs(shapes) do
            local name, x, z, y, tolerance = unpack(point)
            local hit = physics.raycast(vmath.vector3(x, 3, z), vmath.vector3(x, -3, z), group)
            if y == nil then
                assert(not hit, name .. " unexpectedly registered in physics")
                print("DEFOLD_COLLISION_MISS " .. name)
            else
                assert(hit, name .. " failed to register in physics")
                assert(math.abs(hit.position.y - y) < tolerance, name .. " hit height " .. hit.position.y)
                print("DEFOLD_COLLISION_HIT " .. name .. " " .. hit.position.y)
            end
        end
        msg.post("@system:", "exit", {code = 0})
    end)
end
`
}

async function verifyCollisionFlow(t, { format, fixture, count, warnings = 0, rays, verifyManifest }) {
  assert.ok(bob, 'Set ASSET_VIEWER_DEFOLD_BOB to the official Bob archive under test.')
  const root = await testDirectory(t)
  const source = join(root, 'incoming')
  const destination = join(root, 'handoff')
  const project = join(root, 'defold')
  const fab = join(root, 'fab')
  await Promise.all([mkdir(source), mkdir(destination), mkdir(project), mkdir(fab)])
  const originals = await fixture(root, source)
  const packaged = process.env.ASSET_VIEWER_TEST_PACKAGED_DIR
  const executable = packaged ? join(resolve(packaged), 'Asset Viewer.exe') : process.execPath
  const command = packaged ? join(resolve(packaged), 'resources/app.asar/scripts/asset-viewer.mjs') :
    resolve('scripts/asset-viewer.mjs')
  const env = { ...process.env, ASSET_VIEWER_DATA_DIR: join(root, 'data'), FAB_ASSETS_ROOT: fab,
    ...(packaged && { ELECTRON_RUN_AS_NODE: '1' }) }
  const cli = async (...args) => JSON.parse((await run(executable, [command, ...args, '--json'],
    { env, windowsHide: true, timeout: 75_000 })).stdout)
  const { id } = await cli('connect', source)
  await cli('automation-set', id, '--set-json', JSON.stringify({ enabled: false, revision: 0,
    defoldDestination: destination, settings: { formats: [format], exportFormats: 'glb',
      previews: false, duplicates: false } }))
  const workflow = await cli('automation-run', id)
  assert.equal(workflow.phase, 'complete', JSON.stringify(workflow.report))
  assert.deepEqual(workflow.report.defold.issues, [])
  const [delivery] = workflow.report.defold.projects[0].exports
  assert.equal(delivery.compatibility, 'bob-build-pass')
  assert.equal(delivery.collisionShapes, count)
  assert.equal(delivery.collisionWarnings ?? 0, warnings)
  const manifest = JSON.parse(await readFile(join(delivery.directory, 'asset-viewer-handoff.json'), 'utf8'))
  assert.equal(manifest.native.physics, '3D')
  const model = manifest.native.objects.find(item => item.collisionShapeCount === count)
  assert.ok(model)
  verifyManifest?.(manifest, model)
  const shapeFile = await readFile(join(delivery.directory, model.collision), 'utf8')
  const config = join(project, 'game.project')
  const common = '[project]\ntitle = Defold Collider Probe\n[bootstrap]\nmain_collection = /probe.collectionc\n' +
    '[input]\ngame_binding = /probe.input_bindingc\n[display]\nwidth = 480\nheight = 300\n[physics]\n'
  const install = ['defold-install', delivery.directory, config, '--asset', model.sourceId,
    '--editor-version', manifest.native.bob.version, '--editor-sha1', manifest.native.bob.sha1]
  await writeFile(config, common + 'type = 2D\n')
  await assert.rejects(cli(...install), /Тип физики проекта отличается/)
  const settings = common + 'type = 3D\n'
  await writeFile(config, settings)
  const { key } = await cli(...install)
  const installed = await cli(...install, '--plan-key', key)
  assert.equal(await readFile(config, 'utf8'), settings)
  const rebuilt = JSON.parse(await readFile(join(installed.directory, 'asset-viewer-import.json'), 'utf8'))
  const rebase = '/' + basename(dirname(installed.directory)) + '/content'
  const installedShape = await readFile(join(installed.directory, rebuilt.generated.objects[0].collision), 'utf8')
  assert.equal(installedShape.replaceAll('mesh_scene: "' + rebase + '/', 'mesh_scene: "/'), shapeFile)
  for (const file of manifest.native.files.filter(file => /\/collision-\d+\.glb$/.test(file.path))) {
    assert.deepEqual(await readFile(join(installed.directory, file.path)), await readFile(join(delivery.directory, file.path)))
  }
  await Promise.all([
    writeFile(join(project, 'probe.collection'), 'name: "probe"\ninstances { id: "asset" prototype: ' +
      JSON.stringify(installed.objects[0]) + ' }\ninstances { id: "probe" prototype: "/probe.go" }\n'),
    writeFile(join(project, 'probe.go'), 'components { id: "probe" component: "/probe.script" }\n'),
    writeFile(join(project, 'probe.script'), probe(rays)),
    writeFile(join(project, 'probe.input_binding'), ''),
  ])
  const bundle = join(root, 'bundle')
  await run('java', ['-jar', bob, '--root', project, '--archive', '--variant', 'debug',
    '--platform', 'x86_64-win32', '--bundle-output', bundle, 'build', 'bundle'], { timeout: 100_000 })
  const target = join(bundle, 'Defold Collider Probe')
  const engine = (await readdir(target)).find(name => name.endsWith('.exe'))
  assert.ok(engine)
  const { stdout } = await run(join(target, engine), [], { cwd: target, timeout: 15_000 }).catch(error => {
    throw new Error('Defold engine probe failed\n' + error.stdout + '\n' + error.stderr, { cause: error })
  })
  assert.deepEqual([...stdout.matchAll(/DEFOLD_COLLISION_(HIT|MISS) (\w+)/g)].map(match => [match[1], match[2]]),
    rays.map(([name, , , expected]) => [expected === undefined ? 'MISS' : 'HIT', name]), stdout)
  assert.doesNotMatch(stdout, /ERROR:(?:SCRIPT|RESOURCE|GAMEOBJECT|RENDER|GAMESYS|PHYSICS)/)
  t.diagnostic('Bob ' + manifest.native.bob.version + ' · ' +
    stdout.split(/\r?\n/).filter(line => line.includes('DEFOLD_COLLISION_')).join(' · '))
  for (const [path, bytes] of originals) assert.deepEqual(await readFile(path), bytes)
}

test('Bob and Windows runtime verify four authored Unreal colliders after automated export and editor installation',
  { skip: process.platform !== 'win32' || process.env.ASSET_VIEWER_TEST_DEFOLD !== '1', timeout: 240_000 },
  t => verifyCollisionFlow(t, { format: 'unreal-iostore', count: 4,
    async fixture(_root, source) {
      const { path, partitionPaths, toc, data } = await writeIoStoreFixture(source, 'Physics', zenCollisionFixture())
      return [[path, toc], ...partitionPaths.map((part, index) => [part, data[index]])]
    },
    rays: [['box', 0.95, -0.25, 0.15, 0.025], ['sphere', 0.25, 1.25, 0.255, 0.025],
      ['capsule', 0, 0, 0.65, 0.035], ['hull', 2.1, 3.2, 0.507, 0.12]],
  }))

test('automated UE4 Pak import retains the cooked collision opening through a Defold editor handoff',
  { skip: process.platform !== 'win32' || process.env.ASSET_VIEWER_TEST_DEFOLD !== '1', timeout: 240_000 },
  t => verifyCollisionFlow(t, { format: 'unreal-pak', count: 1, warnings: 1,
    async fixture(_root, source) {
      const mesh = cookedStaticMesh({ name: 'Tunnel', body: { complex: true } })
      const broken = cookedStaticMesh({ name: 'Broken', body: { complex: true, broken: true } })
      const bytes = makePak([...mesh, ...broken].map(file => ({ ...file, path: 'Meshes/' + file.path })))
      const path = join(source, 'Tunnel.pak')
      await writeFile(path, bytes)
      return [[path, bytes]]
    },
    verifyManifest(manifest, model) {
      const entry = manifest.entries.find(entry => entry.source.id === model.sourceId)
      assert.deepEqual(entry.defold.shapes.map(shape => shape.type), ['mesh'])
      assert.ok(manifest.native.files.some(file => file.path.endsWith('/collision-1.glb')))
      const broken = manifest.entries.find(entry => entry.source.ext === 'glb' && entry.source.name.includes('Broken'))
      assert.ok(broken?.entry, JSON.stringify(manifest.entries.map(({ source }) => source)))
      assert.deepEqual(broken.defold.collisionIssues, ['collision-source-settings', 'collision-partial'])
      assert.equal(broken.defold.shapes, undefined)
      assert.ok(manifest.native.objects.some(object => object.sourceId === broken.source.id && !object.collision))
    },
    rays: [['left', -0.75, 2.5, 0.65, 0.02], ['right', 0.75, 2.5, 0.65, 0.02],
      ['lintel', 0, 3.25, 0.65, 0.02], ['opening', 0, 2.5], ['render_only', 1.5, 0.5]],
  }))

test('UnityFS colliders reach Defold physics with their authored centers and capsule axis',
  { skip: process.platform !== 'win32' || process.env.ASSET_VIEWER_TEST_UNITY_COLLISION !== '1', timeout: 240_000 },
  t => verifyCollisionFlow(t, { format: 'unityfs', count: 3, warnings: 2,
    async fixture(root, source) {
      let fixture = process.env.ASSET_VIEWER_TEST_UNITY_COLLISION_BUNDLE
      if (!fixture) {
        const { editor } = await locateUnityBridge(process.env.ASSET_VIEWER_TEST_UNITY_VERSION ?? '6000.3.10f1')
        assert.ok(editor, 'Install the selected Unity version or supply a previously generated fixture.')
        fixture = await buildCollisionFixture(root, editor)
      }
      const path = join(source, 'physics.bundle')
      await copyFile(fixture, path)
      return [[path, await readFile(fixture)]]
    },
    rays: [['box', 0.75, -0.25, 0.2, 0.025], ['sphere', -0.75, 0.5, 0.25, 0.025],
      ['capsule', 0.65, -1.25, 0.132, 0.035], ['trigger', 4, 0], ['disabled', 0, 0]],
    verifyManifest(manifest, model) {
      const solid = manifest.entries.find(entry => entry.source.id === model.sourceId)
      assert.match(solid.source.name, /Solid/)
      assert.deepEqual(solid.defold.collisionIssues, ['collision-partial'])
      const shared = manifest.entries.find(entry => /Shared/.test(entry.source.name))
      assert.deepEqual(shared.defold.collisionIssues, ['collision-ambiguous'])
      assert.equal(shared.defold.shapes, undefined)
      const plain = manifest.entries.find(entry => /Plain/.test(entry.source.name))
      assert.equal(plain.defold, undefined)
    },
  }))
