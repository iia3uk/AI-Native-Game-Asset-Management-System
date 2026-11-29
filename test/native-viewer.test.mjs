import assert from 'node:assert/strict'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import hdf5 from 'h5wasm/node'
import { fabNativeFile, fabUnrealSource } from '../core/library/fab/native-files.mjs'
import { inspectPainterProject } from '../core/engines/substance-painter/inspect.mjs'
import { unrealBlueprintLinks } from '../core/engines/unreal/viewer/blueprint-links.mjs'
import { staticMeshPreview } from '../core/conversion/unreal/raw-viewer-glb.mjs'
import { editorFixture } from './fixtures/unreal-editor-package.mjs'

async function directory(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'asset-viewer-native-test-')))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }))
  return root
}

test('Fab native preview resolves an exact file from one extracted package', async t => {
  const root = await directory(t)
  const pack = 'e36bb2ab-6e50-4762-a579-be43e63e006e'
  const other = 'ed654cc7-857b-4940-a2bc-ee367cefe4c8'
  const packPath = 'Unpacked/' + pack + '/archive'
  const id = '9917ce8d035d61a7012b4560c7d025a6'
  const path = packPath + '/Content/Mesh.uasset'
  await mkdir(join(root, packPath, 'Content'), { recursive: true })
  await writeFile(join(root, path), 'native')
  const file = { id, path, ext: 'uasset' }
  const resolved = await fabNativeFile(root, pack, id, { id: pack, files: [file] })
  assert.equal(resolved.file.path, 'Content/Mesh.uasset')
  assert.equal(await fabUnrealSource(resolved), join(root, packPath, 'Content'))
  assert.equal(await fabNativeFile(root, other, id, { id: other, files: [file] }), null)
  assert.equal(await fabNativeFile(root, pack, id, { id: pack, files: [file, file] }), null)
  assert.equal(await fabNativeFile(root, pack, id, { id: pack, files: [{ ...file, ext: 'blend' }] }), null)
  assert.equal(await fabNativeFile(root, pack, id, { id: pack, files: [{ ...file, path: '../' + path }] }), null)
})

test('Painter reads project texture-set metadata from the selected HDF5 file', async t => {
  const root = await directory(t)
  await hdf5.ready
  const path = join(root, 'material.spp')
  const project = new hdf5.File(path, 'w')
  project.create_dataset({ name: 'projectsettings.ini', data: Uint8Array.of(1) })
  const paint = project.create_group('paint')
  paint.create_dataset({ name: 'scene.assbin', data: Uint8Array.from(Buffer.from('ASSIMP.binary-dump.payload')) })
  const editor = project.create_group('editor')
  const settings = { exportList: [{ rootPath: 'Золото' }, { rootPath: 'Gold' }, { rootPath: 'Gold' }] }
  editor.create_dataset({ name: 'exporterv2.json', data: Uint8Array.from(Buffer.from(JSON.stringify(settings))) })
  project.close()
  const result = await inspectPainterProject(root, 'material.spp', undefined, true)
  assert.deepEqual(result.project, { meshBytes: 26, textureSets: ['Золото', 'Gold'] })
  assert.equal(Buffer.from(result.mesh).toString(), 'ASSIMP.binary-dump.payload')

  await writeFile(join(root, 'fake.spp'), 'not a Painter project')
  assert.deepEqual(await inspectPainterProject(root, 'fake.spp'), { code: 'painter-project-layout' })
})

test('UE4 Blueprint preview links only typed mesh imports in the local game mount', () => {
  const bytes = editorFixture(({ none }) => ({
    imports: [['Class', 'Blueprint', -2], ['Package', '/Script/Engine'],
      ['StaticMesh', 'Floor', -4], ['Package', '/Game/Example/Floor'],
      ['Texture2D', 'Icon', -6], ['Package', '/Game/Example/Icon'],
      ['StaticMesh', 'Mismatched', -8], ['Package', '/Game/Example/Other'],
      ['StaticMesh', 'DefaultFloor', -10], ['Package', '/Engine/Example/DefaultFloor']],
    objects: [[-1, 'Layout', 0, none]],
  }), { legacy: true })
  bytes.writeInt32LE(513, 12)
  bytes.writeInt32LE(17, 40)
  assert.deepEqual(unrealBlueprintLinks(bytes, 513), ['/Game/Example/Floor'])
  assert.equal(unrealBlueprintLinks(bytes, 514), null)
})

test('Unreal mesh preview uses bounded section indexes and preserves UVs and material slots', () => {
  const mesh = {
    positions: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0), uvs: Float32Array.of(0, 0, 1, 0, 0, 1),
    indices: Uint16Array.of(0, 1, 2), sections: [{ start: 0, count: 3, materialName: 'Floor' }],
    bounds: { min: [0, 0, 0], max: [1, 1, 0] },
  }
  const preview = staticMeshPreview(mesh, 'Mesh.uasset')
  const definition = JSON.parse(preview.toString('utf8', 20, 20 + preview.readUInt32LE(12)))
  assert.equal(definition.meshes[0].primitives[0].attributes.TEXCOORD_0, 1)
  assert.equal(definition.materials[0].name, 'Floor')
  assert.equal(staticMeshPreview({ ...mesh, indices: Uint16Array.of(0, 1, 9) }, 'bad'), null)
})
