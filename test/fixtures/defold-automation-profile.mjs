import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { installDefoldHandoff } from '../../core/engines/defold/editor/install.mjs'
import { encodePngScanlines } from '../../core/files/png.mjs'
import { checker, model } from '../../examples/defold-demo/media.mjs'
import { unityEntries, writeUnityFixture } from './unitypackage.mjs'

const run = promisify(execFile)
const maxEdge = 960

async function compiledModelMap(bob, root, platform, delivery, manifest) {
  const directory = join(root, 'compile-texture-' + platform)
  await cp(delivery.directory, directory, { recursive: true, errorOnExist: true, force: false })
  await Promise.all([writeFile(join(directory, 'game.project'), '[project]\ntitle = Texture profile verification\n' +
    '[bootstrap]\nmain_collection = /' + manifest.native.collection + 'c\n' +
    '[input]\ngame_binding = /texture.input_bindingc\n' +
    '[graphics]\ntexture_profiles = /' + manifest.native.textureProfiles + '\n'),
  writeFile(join(directory, 'texture.input_binding'), '')])
  await run('java', ['-jar', bob, '--root', directory, '--output', 'profile-build', '--platform', platform,
    '--texture-compression', 'build'], { timeout: 120_000, windowsHide: true })
  const asset = manifest.entries.find(entry => entry.source.name === 'Prop.gltf')
  const native = manifest.native.objects.find(object => object.sourceId === asset.source.id)
  const map = asset.files.find(path => posix.basename(path) === 'Wide.png')
  assert.ok((await readFile(join(directory, native.component), 'utf8')).includes('/' + map + '"'))
  const file = join(directory, 'profile-build', map.replace(/\.png$/, '.texturec'))
  const inspector = join(directory, 'ReadTexture.java')
  await writeFile(inspector, `
import java.nio.*;
import java.nio.file.*;
import com.dynamo.graphics.proto.Graphics.TextureImage;
class ReadTexture {
  public static void main(String[] args) throws Exception {
    ByteBuffer data = ByteBuffer.wrap(Files.readAllBytes(Path.of(args[0]))).order(ByteOrder.LITTLE_ENDIAN);
    byte[] header = new byte[data.getInt()];
    data.get(header);
    var image = TextureImage.parseFrom(header).getAlternatives(0);
    System.out.printf("%d %d %s", image.getWidth(), image.getHeight(), image.getCompressionType());
  }
}
`)
  const { stdout } = await run('java', ['-cp', bob, inspector, file], { timeout: 20_000, windowsHide: true })
  const [width, height, compression] = stdout.trim().split(' ')
  assert.deepEqual([Number(width), Number(height), compression], [512, 256, 'COMPRESSION_TYPE_BASIS_UASTC'])
  return { width: Number(width), height: Number(height), compression, bytes: (await readFile(file)).length }
}

export async function verifyDefoldAutomationProfiles(app, root, defoldTarget, bob) {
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
    const prop = model(false, { external: true })
    prop.document.images[0].uri = 'Wide.png'
    const width = maxEdge, height = 512
    const color = encodePngScanlines(width, height, Buffer.alloc((width * 3 + 1) * height), { srgb: true })
    await writeUnityFixture(file, [
      ...unityEntries('1'.repeat(32), 'Assets/Prop.gltf', Buffer.from(JSON.stringify(prop.document))),
      ...unityEntries('2'.repeat(32), 'Assets/Animated.glb', model(true)),
      ...unityEntries('3'.repeat(32), 'Assets/Sprite.png', checker()),
      ...unityEntries('4'.repeat(32), 'Assets/Panel.bin', prop.binary),
      ...unityEntries('5'.repeat(32), 'Assets/Wide.png', color),
    ])
    const initial = await readFile(file)
    const { library } = await post('/api/index/libraries', { path: source })
    const { project } = await post('/api/index/projects', {
      name: 'Auto ' + platform, engine: 'defold', platform, limits: { maxTriangles: 20, maxTextureEdge: maxEdge }, defoldTarget,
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
    assert.equal(delivery.skipped, 1)
    const manifest = JSON.parse(await readFile(join(delivery.directory, 'asset-viewer-handoff.json'), 'utf8'))
    const propEntry = manifest.entries.find(entry => entry.source.name === 'Prop.gltf')
    const spriteEntry = manifest.entries.find(entry => entry.source.name === 'Sprite.png')
    assert.ok(propEntry?.entry && spriteEntry?.entry, 'The source model and sprite must be included')
    const expectedObjects = {
      [propEntry.source.id]: 'model',
      [spriteEntry.source.id]: 'sprite',
    }
    // Blender can add a GLB derivative alongside the original glTF.
    const derivative = manifest.entries.find(entry =>
      entry.source.name === 'Prop.glb' && entry.source.path.startsWith('Previews/'))
    if (derivative) expectedObjects[derivative.source.id] = 'model'
    assert.equal(delivery.objects, Object.keys(expectedObjects).length)
    assert.equal(manifest.native.objects.length, delivery.objects)
    assert.deepEqual(Object.fromEntries(manifest.native.objects.map(({ sourceId, type }) => [sourceId, type])),
      expectedObjects)
    assert.equal(manifest.native.texturePreset, preset)
    assert.equal(manifest.native.textureMaxEdge, maxEdge)
    const profile = await readFile(join(delivery.directory, manifest.native.textureProfiles), 'utf8')
    assert.ok(profile.includes('name: "Asset Viewer Media ' + preset + ' ' + maxEdge + '"'))
    assert.match(profile, /name: "Asset Viewer Media .*compressor: "BasisU".*max_texture_size: 960.*premultiply_alpha: false/)
    assert.match(profile, /name: "Asset Viewer Atlas .*compressor: "BasisU".*max_texture_size: 960/)
    assert.equal(manifest.entries.find(entry => entry.source.name === 'Animated.glb').issue, 'budget-fail')
    assert.deepEqual(await readFile(file), initial)
    const texture = await compiledModelMap(bob, root, bobPlatform, delivery, manifest)
    const game = join(root, 'profile-install-' + preset)
    await mkdir(game)
    const gameProject = join(game, 'game.project')
    const settings = '[project]\ntitle = Texture profile install\n'
    await writeFile(gameProject, settings)
    const options = { editorVersion: defoldTarget.version, editorSha1: defoldTarget.sha1,
      protectedRoots: [source], signal: AbortSignal.timeout(30_000) }
    const review = await installDefoldHandoff(delivery.directory, gameProject, options)
    const installed = await installDefoldHandoff(delivery.directory, gameProject, { ...options, key: review.key })
    const installedProfile = await readFile(join(game, installed.textureProfiles.slice(1)), 'utf8')
    const prefix = installed.textureProfiles.slice(0, -manifest.native.textureProfiles.length)
    assert.equal(installedProfile, profile.replaceAll('/' + manifest.folder, prefix + manifest.folder))
    assert.equal(await readFile(gameProject, 'utf8'), settings)
    reports.push({ platform, ...delivery, texture })
  }
  return reports
}
