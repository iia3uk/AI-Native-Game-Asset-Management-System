import assert from 'node:assert/strict'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { encodeGlb } from '../../core/conversion/glb.mjs'
import { locateBatchBlender } from '../../core/engines/blender/batch.mjs'
import { runBlender } from '../../core/engines/blender/runner.mjs'
import { glb } from './materials.mjs'
import { verifyBrokenClip, verifyClipFiles, verifyClipMotion } from './clips.mjs'

const rig = { joints: 7, maxInfluences: 7 }
const names = ['Pelvis', 'Spine', 'Arm', 'Hand', 'Thumb', 'Finger', 'Head']
const seven = [.25, .2, .18, .14, .1, .08, .05]
const meshOf = report => report.assets.find(item => item.name === 'SkinnedBody')
const loadJson = async path => JSON.parse(await readFile(path, 'utf8'))
const close = (a, b, tolerance = 0.00003) => assert.ok(Math.abs(a - b) <= tolerance, `Expected ${b}, got ${a}`)

export async function verifySkinBundle(root, query) {
  const bundle = join(root, 'Bundles', 'skin.bundle')
  const inspect = await query('unity-bundle', bundle, '--inspect')
  assert.equal(inspect.status, 'completed', JSON.stringify(inspect))
  assert.deepEqual(inspect.resources.map(entry => entry.name), ['skin-clips.bundle', 'skin-geometry.bundle'])
  const inspected = meshOf(inspect)
  assert.deepEqual(inspected.skin, rig)
  assert.equal(inspected.sourceArchive, 2)
  assert.notEqual(inspected.meshMaterials.rendererMember, inspected.member)
  assert.equal(inspected.meshMaterials.status, 'linked')
  assert.ok(inspected.meshMaterials.slots.every(slot => slot.fileId === 0))
  assert.equal(inspected.clips.length, 2)
  const orphan = await query('unity-bundle', join(root, 'Bundles', 'skin-geometry.bundle'), '--inspect')
  assert.equal(meshOf(orphan).issue, 'unity-bundle-skin-rig-missing')

  const result = await query('unity-bundle', bundle, '--fbx')
  assert.equal(result.status, 'completed', JSON.stringify(result))
  assert.equal(result.converted, 5)
  const manifest = await loadJson(join(result.output, 'manifest.json'))
  const mesh = meshOf(manifest)
  assert.deepEqual(mesh.skin, rig)
  assert.equal(mesh.artifact.method, 'assetstools-unityfs-skinned-mesh')
  assert.equal(mesh.materialPreview, 'bound')
  const bytes = await readFile(join(result.output, mesh.artifact.path))
  await verifyGlbRig(bytes)
  await verifyClipFiles(manifest, result.output, result.library, query)
  const { job } = await query('package-import', bundle)
  assert.equal(job.status, 'completed', JSON.stringify(job))
  const exportArgs = ['package-export', job.id, root, '--asset', String(manifest.assets.indexOf(mesh))]
  const exportPlan = await query(...exportArgs)
  assert.deepEqual([exportPlan.assets, exportPlan.unresolved], [5, 0])
  const saved = await query(...exportArgs, '--plan-key', exportPlan.key)
  assert.deepEqual((await loadJson(join(saved.directory, 'manifest.json'))).assets.map(item => item.name).sort(),
    ['SkinFabric', 'SkinFabricColor', 'SkinPulse', 'SkinReach', 'SkinnedBody'])
  assert.equal((await query('unity-bundle', bundle, '--fbx')).reused, true)

  const fbx = mesh.exports[0]
  if (fbx.status !== 'requires-tool') await verifyFbxRig(root, result.output, fbx)
  await verifyBrokenSkin(root, query)
  await verifyBrokenClip(root, query)
}

async function verifyGlbRig(bytes) {
  const { document, bin } = glb(bytes)
  const skin = document.skins[0]
  assert.deepEqual(skin.joints.map(joint => document.nodes[joint].name), names)
  assert.equal(document.nodes[skin.skeleton].name, 'Pelvis')
  const inverse = document.accessors[skin.inverseBindMatrices]
  const view = document.bufferViews[inverse.bufferView]
  assert.deepEqual([inverse.type, inverse.count], ['MAT4', 7])
  assert.deepEqual([48, 52, 56].map(offset => bin.readFloatLE(view.byteOffset + offset)), [.5, -.25, -.875])
  const node = name => document.nodes.find(entry => entry.name === name)
  assert.deepEqual(node('SkinAvatar').translation, [1, 2, -3])
  assert.deepEqual(node('SkinBody').translation, [.5, .25, -1])
  assert.ok(node('SpineOffset').children.includes(document.nodes.indexOf(node('Spine'))))
  assert.ok(node('SkinBody').children.includes(document.nodes.indexOf(node('SkinnedBody'))))
  assert.ok(document.materials[0].pbrMetallicRoughness.baseColorTexture)
  assert.equal(document.meshes[0].primitives.length, 2)
  const first = document.meshes[0].primitives[0]
  assert.equal(first.attributes.COLOR_0, undefined)
  const color = document.accessors[first.attributes._UNITY_COLOR_0]
  const offset = document.bufferViews[color.bufferView].byteOffset
  assert.deepEqual([0, 4, 8, 12].map(value => Math.round(bin.readFloatLE(offset + value) * 255)), [23, 98, 163, 241])
  assert.notEqual(first.attributes.TEXCOORD_1, undefined)

  // Node exercises Three.js skinning here. The desktop smoke loads the real embedded texture.
  delete document.materials[0].pbrMetallicRoughness.baseColorTexture
  delete document.images
  delete document.textures
  delete document.samplers
  const loaded = await new GLTFLoader().parseAsync(Uint8Array.from(encodeGlb(document, [bin], bin.length)).buffer, '')
  const { scene } = loaded
  verifyClipMotion(loaded)
  const sections = []
  scene.traverse(object => { if (object.isSkinnedMesh) sections.push(object) })
  assert.equal(sections.length, 2)
  const section = sections[0]
  assert.ok(sections.every(object => object.hasExtraSkinWeights))
  assert.deepEqual(section.skeleton.bones.map(bone => bone.name), names)
  const weights = ['skinWeight', 'weights_1'].flatMap(name => [0, 1, 2, 3].map(i => section.geometry.attributes[name].getComponent(2, i)))
  assert.equal(weights[7], 0)
  seven.forEach((weight, index) => close(weights[index], weight))
  scene.updateMatrixWorld(true)
  const old = [1, 2, 3].map(index => section.getVertexPosition(index, new Vector3()))
  close(old[1].x, 1)
  close(old[1].y, 0)
  close(old[1].z, 0)
  section.skeleton.getBoneByName('Head').position.x += 2
  scene.updateMatrixWorld(true)
  const current = [1, 2, 3].map(index => section.getVertexPosition(index, new Vector3()))
  close(current[0].distanceTo(old[0]), 0)
  close(current[1].x - old[1].x, 2 * seven[6])
  close(current[2].x - old[2].x, 2)
}

async function verifyFbxRig(root, output, fbx) {
  assert.equal(fbx.status, 'converted', JSON.stringify(fbx))
  const blender = await locateBatchBlender()
  const report = join(root, 'unity-skin-fbx.json')
  const source = join(root, 'verify-skin.fbx')
  // Blender's Windows FBX importer may fail on the full cache path.
  await copyFile(join(output, fbx.path), source)
  const script = fileURLToPath(new URL('../fixtures/unity-bundle/inspect-skin-fbx.py', import.meta.url))
  await runBlender(blender.executable, ['--threads', '2', '--python-exit-code', '1', '--python', script, '--', source, report],
    { cwd: root, timeout: 30_000 })
  const { meshes, actions } = await loadJson(report)
  const weights = meshes.flatMap(item => item.weights).find(row => Object.keys(row).length === names.length)
  assert.ok(weights, JSON.stringify(meshes))
  names.forEach((name, index) => close(weights[name], seven[index]))
  assert.ok(meshes.every(mesh => names.every(name => mesh.bones.includes(name)) &&
    mesh.materials.some(name => name === 'SkinFabric') && mesh.uvLayers === 2))
  close(actions.SkinReach.duration, 1.375)
  close(actions.SkinPulse.duration, .6)
  close(Math.max(...actions.SkinReach.location), 1.5)
  close(Math.max(...actions.SkinPulse.scale), .5)
  ;[.75, 1.5, 1.078125, 0].forEach((value, index) => close(actions.SkinReach.headX[index], value, .00015))
  assert.ok(Math.max(...actions.SkinReach.armRotation) > .2)
}

async function verifyBrokenSkin(root, query) {
  const source = join(root, 'Bundles', 'uncompressed')
  const target = join(root, 'broken-unity-skin')
  await mkdir(target)
  await copyFile(join(source, 'skin.bundle'), join(target, 'skin.bundle'))
  await copyFile(join(source, 'skin.bundle.manifest'), join(target, 'skin.bundle.manifest'))
  await copyFile(join(source, 'skin-clips.bundle'), join(target, 'skin-clips.bundle'))
  const original = await readFile(join(source, 'skin-geometry.bundle'))
  const offsets = Buffer.alloc(28)
  ;[7, 8, 12, 19, 20, 22, 26].forEach((value, index) => offsets.writeUInt32LE(value, index * 4))
  const at = original.indexOf(offsets)
  assert.ok(at >= 0 && original.lastIndexOf(offsets) === at, 'Native variable weight offsets should be unique')
  for (const [issue, alter] of [
    ['unity-bundle-skin-weight-layout', bytes => bytes.writeUInt32LE(999, at + 12)],
    ['unity-bundle-skin-joint', bytes => bytes.writeUInt16LE(32, at + offsets.length)],
  ]) {
    const malformed = Buffer.from(original)
    alter(malformed)
    await writeFile(join(target, 'skin-geometry.bundle'), malformed)
    const outcome = await query('unity-bundle', join(target, 'skin.bundle'), '--inspect')
    assert.equal(outcome.status, 'completed', JSON.stringify(outcome))
    assert.equal(meshOf(outcome).issue, issue)
    assert.equal(outcome.assets.find(asset => asset.name === 'SkinFabricColor').status, 'available')
  }
}
