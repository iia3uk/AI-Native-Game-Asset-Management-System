import assert from 'node:assert/strict'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AnimationMixer, LoopOnce } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const byName = (report, name) => report.assets.find(asset => asset.name === name)
const close = (a, b) => assert.ok(Math.abs(a - b) < 0.0001, `Expected ${b}, got ${a}`)

export function verifyClipMotion({ scene, animations }) {
  assert.deepEqual(animations.map(clip => clip.name).sort(), ['SkinPulse', 'SkinReach'])
  const head = scene.getObjectByName('Head')
  const arm = scene.getObjectByName('Arm')
  assert.ok(head?.isBone && arm?.isBone)
  const beforeRotation = arm.quaternion.clone()
  const mixer = new AnimationMixer(scene)
  const reach = animations.find(clip => clip.name === 'SkinReach')
  close(reach.duration, 1.375)
  mixer.clipAction(reach).setLoop(LoopOnce, 0).play()
  mixer.setTime(.375)
  close(head.position.x, 1.5)
  close(head.position.y, .5)
  close(head.position.z, -.25 * .375 / 1.375)
  assert.ok(arm.quaternion.angleTo(beforeRotation) > .2)
  mixer.stopAllAction()
  const pulse = animations.find(clip => clip.name === 'SkinPulse')
  close(pulse.duration, .6)
  mixer.clipAction(pulse).setLoop(LoopOnce, 0).play()
  mixer.setTime(.3)
  ;[1.25, 1, .875].forEach((value, axis) => close(head.scale.getComponent(axis), value))
  mixer.stopAllAction()
}

export async function verifyClipFiles(manifest, output, library, query) {
  for (const [name, layout, duration, tracks, keys] of [['SkinReach', 'named', 1.375, 2, 5], ['SkinPulse', 'generic', .6, 1, 2]]) {
    const entry = byName(manifest, name)
    assert.equal(entry.status, 'converted')
    assert.deepEqual(entry.animation, { duration, tracks, keys, layout })
    assert.equal(entry.artifact.method, 'assetstools-unityfs-transform-animation')
    const data = JSON.parse(await readFile(join(output, entry.artifact.path), 'utf8'))
    assert.equal(data.coordinateSystem, 'gltf')
    assert.equal(data.tracks.length, tracks)
    assert.equal(data.duration, duration)
    if (layout === 'named') {
      assert.equal(data.tracks[0].path, 'Pelvis/SpineOffset/Spine/Head')
      assert.deepEqual(data.tracks[0].times, [0, .375, 1.375])
    } else {
      assert.equal(data.tracks[0].pathHash, 960631001)
      assert.deepEqual(data.tracks[0].times, [0, .6])
    }
    const preview = entry.exports[0]
    assert.equal(preview.role, 'skeleton-animation')
    const bytes = await readFile(join(output, preview.path))
    const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
    assert.equal(animations[0].name, name)
    close(animations[0].duration, duration)
    assert.ok(scene.getObjectByName('Head').isBone)
    assert.equal(scene.getObjectByProperty('isSkinnedMesh', true), undefined)
    const indexed = await query('search', 'Clip-' + name, '--library', library.id)
    assert.ok(indexed.assets.some(asset => asset.path === preview.path))
  }
}

export async function verifyBrokenClip(root, query) {
  const target = join(root, 'broken-unity-clip')
  const source = join(root, 'Bundles', 'uncompressed')
  await mkdir(target)
  for (const file of ['skin.bundle', 'skin.bundle.manifest', 'skin-geometry.bundle']) {
    await copyFile(join(source, file), join(target, file))
  }
  const input = await readFile(join(source, 'skin-clips.bundle'))
  const sentinel = Buffer.alloc(44)
  const words = [0xff7fffff, 3, 0, 0, 0, 0, 0x3f800000, 1, 0, 0, 0]
  words.forEach((value, index) => sentinel.writeUInt32LE(value, index * 4))
  const offset = input.indexOf(sentinel)
  assert.ok(offset >= 0 && input.lastIndexOf(sentinel) === offset, 'Native StreamedClip sentinel must be unique')
  input.writeUInt32LE(777, offset + 8)
  await writeFile(join(target, 'skin-clips.bundle'), input)
  const inspected = await query('unity-bundle', join(target, 'skin.bundle'), '--inspect')
  assert.equal(inspected.status, 'completed')
  assert.equal(byName(inspected, 'SkinPulse').issue, 'unity-bundle-animation-stream')
  const mesh = byName(inspected, 'SkinnedBody')
  assert.equal(mesh.status, 'available')
  assert.equal(mesh.unboundClips, 1)
  assert.equal(mesh.clips.length, 1)
  assert.equal(mesh.clips[0].pathId, byName(inspected, 'SkinReach').pathId)
}
