import assert from 'node:assert/strict'
import { readIndexedMaterials } from './indexed-materials.mjs'
import { verifyUnityBundle } from './unity-bundle.mjs'

export async function verifyUnityHdrpDetail(webContents, waitFor, fixture) {
  await verifyUnityBundle(webContents, waitFor, fixture, { hdrpDetails: true })
  const values = await readIndexedMaterials(webContents, 'Mesh-HdrpDetailMesh', material => ({
    alphaTest: material.alphaTest, colorUv: material.map?.channel ?? null,
    roughnessUv: material.roughnessMap?.channel ?? null, normalUv: material.normalMap?.channel ?? null,
    ao: Boolean(material.aoMap), metallic: material.metalness,
  }))
  assert.deepEqual(values.HdrpDetailLinked, {
    alphaTest: .375, colorUv: 0, roughnessUv: 0, normalUv: 0, ao: true, metallic: 1,
  })
  assert.deepEqual(values.HdrpDetailStandalone, {
    alphaTest: 0, colorUv: 1, roughnessUv: 1, normalUv: null, ao: false, metallic: .25,
  })
}
