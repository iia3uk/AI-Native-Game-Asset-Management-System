import assert from 'node:assert/strict'
import { readIndexedMaterials } from './indexed-materials.mjs'
import { verifyUnityBundle } from './unity-bundle.mjs'

export async function verifyUnityHdrp(webContents, waitFor, fixture) {
  await verifyUnityBundle(webContents, waitFor, fixture, { hdrp: true })
  const values = await readIndexedMaterials(webContents, 'Mesh-HdrpLitMesh', material => ({
    alphaTest: material.alphaTest, side: material.side, emissiveUv: material.emissiveMap?.channel ?? null,
    baseUv: material.map?.channel ?? null, reflectionUv: material.specularColorMap?.channel ?? null, aoUv: material.aoMap?.channel ?? null,
    transparent: material.transparent, opacity: material.opacity,
  }))
  assert.deepEqual(values.HdrpCutout, { alphaTest: .375, side: 2, emissiveUv: 1, baseUv: 0, reflectionUv: null, aoUv: 0,
    transparent: false, opacity: 1 })
  assert.deepEqual(values.HdrpSpecular, { alphaTest: 0, side: 0, emissiveUv: null, baseUv: 1, reflectionUv: 1, aoUv: 1,
    transparent: false, opacity: 1 })
  assert.deepEqual(values.HdrpAlpha, { alphaTest: 0, side: 0, emissiveUv: null, baseUv: 0, reflectionUv: null, aoUv: null,
    transparent: true, opacity: .5 })
}
