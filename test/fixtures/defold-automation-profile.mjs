import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { checker, model } from '../../examples/defold-demo/media.mjs'
import { unityEntries, writeUnityFixture } from './unitypackage.mjs'

export async function verifyDefoldAutomationProfiles(app, root, defoldTarget) {
  const automation = '/api/index/automation'
  const post = async (route, input) => {
    const response = await app.post(route, input)
    assert.ok(response.ok, await response.clone().text())
    return response.json()
  }
  const reports = []
  for (const [platform, bobPlatform, preset] of [['HTML5', 'wasm-web', 'html5'], ['Mobile', 'arm64-android', 'mobile']]) {
    const source = join(root, 'auto-' + preset)
    const destination = join(root, 'delivery-' + preset)
    await Promise.all([mkdir(source), mkdir(destination)])
    const file = join(source, 'Source.unitypackage')
    await writeUnityFixture(file, [
      ...unityEntries('1'.repeat(32), 'Assets/Prop.glb', model(false)),
      ...unityEntries('2'.repeat(32), 'Assets/Animated.glb', model(true)),
      ...unityEntries('3'.repeat(32), 'Assets/Sprite.png', checker()),
    ])
    const initial = await readFile(file)
    const { library } = await post('/api/index/libraries', { path: source })
    const { project } = await post('/api/index/projects', {
      name: 'Auto ' + platform, engine: 'defold', platform, limits: { maxTriangles: 20 }, defoldTarget,
    })
    const saved = await post(automation, { libraryId: library.id, revision: 0, enabled: true,
      defoldDestination: destination, defoldProfileProject: project.id,
      settings: { formats: ['unitypackage'], exportFormats: 'glb', previews: false, duplicates: false } })
    const url = automation + '/' + saved.runs[0].id
    let run
    const deadline = Date.now() + 120_000
    do {
      const response = await app.request(url)
      assert.ok(response.ok, await response.clone().text())
      run = (await response.json()).run
      if (run.finishedAt) break
      await delay(250)
    } while (Date.now() < deadline)
    assert.equal(run.phase, 'complete', JSON.stringify(run))
    const [delivery] = run.report.defold.projects[0].exports
    assert.equal(delivery.compatibility, 'bob-build-pass')
    assert.deepEqual(delivery.bob, { ...defoldTarget, platform: bobPlatform })
    assert.equal(delivery.objects, 2)
    assert.equal(delivery.skipped, 1)
    const manifest = JSON.parse(await readFile(join(delivery.directory, 'asset-viewer-handoff.json'), 'utf8'))
    assert.equal(manifest.native.texturePreset, preset)
    assert.match(await readFile(join(delivery.directory, manifest.native.textureProfiles), 'utf8'), /BasisU/)
    assert.equal(manifest.entries.find(entry => entry.source.name === 'Animated.glb').issue, 'budget-fail')
    assert.deepEqual(await readFile(file), initial)
    reports.push({ platform, ...delivery })
  }
  return reports
}
