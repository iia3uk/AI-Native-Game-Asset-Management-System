import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { collisionPreview } from '../core/conversion/unreal/collision/gltf.mjs'
import { unrealCollisionShapes } from '../core/engines/defold/collision/unreal.mjs'
import { fileInfo } from '../core/files/asset-files.mjs'
import { readCookedCollision } from '../core/engines/unreal/collision/cooked.mjs'
import { readCookedTables } from '../core/engines/unreal/cooked-package/file.mjs'
import { cookedStaticMesh } from './fixtures/unreal-cooked-static-mesh.mjs'
import { testDirectory } from './server-fixture.mjs'

async function readFixture(root, name, split, options) {
  const files = cookedStaticMesh({ name, split, body: { complex: true, ...options } })
  await Promise.all(files.map(file => writeFile(join(root, file.path), file.content)))
  const header = await fileInfo(root, name + '.uasset')
  const companions = split ? new Map([['uexp', await fileInfo(root, name + '.uexp')]]) : new Map()
  const table = await readCookedTables(root, header)
  const mesh = table.topLevel(new Set(['StaticMesh']))
  return readCookedCollision(root, { header, files: companions }, table, mesh)
}

test('UE4 cooked physics prefers the owned triangle mesh in Complex As Simple mode', async t => {
  const root = await testDirectory(t)
  for (const indexBytes of [1, 2, 4]) {
    const { collision } = await readFixture(root, 'Tunnel' + indexBytes, indexBytes !== 2, { indexBytes })
    assert.equal(collision.traceMode, 'CTF_UseComplexAsSimple')
    assert.deepEqual(collision.omitted, [])
    assert.deepEqual(collision.shapes.map(shape => shape.type), ['mesh'])
    assert.equal(collision.shapes[0].source, 'physx-3.4-mesh-v15')
    assert.equal(collision.shapes[0].indices.length, 18)
    assert.ok(collisionPreview(collision.shapes).buffer)
    const native = unrealCollisionShapes(collision, '3D', '1.14.1')
    assert.deepEqual(native.issues, [])
    assert.deepEqual(native.shapes[0].data.slice(0, 3), [-1, 0.65, 1.5])
    assert.deepEqual(native.shapes[0].indices.slice(0, 3), [0, 2, 1])
    assert.deepEqual(unrealCollisionShapes(collision, '3D', '1.13.1').issues, ['collision-needs-defold-mesh'])
    assert.deepEqual(unrealCollisionShapes(collision, '2D', '1.14.1').issues, ['collision-needs-3d'])
  }
  const { collision, issue } = await readFixture(root, 'Broken', true, { broken: true })
  assert.equal(issue, 'unreal-cooked-collision-complex')
  assert.deepEqual(collision.omitted, [{ field: 'CookedFormatData' }])
  assert.deepEqual(unrealCollisionShapes(collision, '3D', '1.14.1'), { shapes: [], issues: ['collision-source-settings'] })
  assert.equal((await readFixture(root, 'OtherOwner', true, { wrongOwner: true })).issue, 'unreal-cooked-collision-layout')
})
