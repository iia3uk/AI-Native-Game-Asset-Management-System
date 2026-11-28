import assert from 'node:assert/strict'
import { readIndexedMaterials } from './indexed-materials.mjs'
import { verifyUnityBundle } from './unity-bundle.mjs'

export async function verifyUnityUrpDetail(webContents, waitFor, fixture) {
  await verifyUnityBundle(webContents, waitFor, fixture, { details: true })
  const values = await readIndexedMaterials(webContents, 'Mesh-UrpDetailMesh', material => ({
    alphaTest: material.alphaTest,
    colorWidth: material.map?.image.width ?? null,
    normalWidth: material.normalMap?.image.width ?? null,
    normalScale: material.normalMap?.repeat.toArray() ?? null,
    normalOffset: material.normalMap?.offset.toArray() ?? null,
  }))
  assert.equal(values.UrpDetailScaled.alphaTest, .4375)
  assert.deepEqual([values.UrpDetailScaled.colorWidth, values.UrpDetailScaled.normalWidth], [4, 4])
  assert.deepEqual([values.UrpDetailTiled.colorWidth, values.UrpDetailNonPeriodic.colorWidth], [8, 4])
  assert.deepEqual(values.UrpDetailNormalOnly, {
    alphaTest: 0, colorWidth: null, normalWidth: 4, normalScale: [2, .5], normalOffset: [.125, .25],
  })
}
