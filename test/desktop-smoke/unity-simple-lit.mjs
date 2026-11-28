import assert from 'node:assert/strict'
import { readIndexedMaterials } from './indexed-materials.mjs'
import { verifyUnityBundle } from './unity-bundle.mjs'

export async function verifyUnitySimpleLit(webContents, waitFor, fixture) {
  await verifyUnityBundle(webContents, waitFor, fixture, { simpleLit: true })
  const values = await readIndexedMaterials(webContents, 'Mesh-SimpleLitMesh', material => ({
    alphaTest: material.alphaTest, side: material.side, highlight: material.specularIntensity,
    highlightMap: Boolean(material.specularColorMap), roughnessMap: Boolean(material.roughnessMap),
    transparent: material.transparent, opacity: material.opacity,
  }))
  assert.deepEqual(values, {
    SimpleCutout: { alphaTest: .375, side: 2, highlight: 1, highlightMap: true, roughnessMap: true, transparent: false, opacity: .875 },
    SimpleSourceAlpha: { alphaTest: .25, side: 0, highlight: 1, highlightMap: false, roughnessMap: true, transparent: false, opacity: .75 },
    SimpleFade: { alphaTest: 0, side: 0, highlight: 0, highlightMap: false, roughnessMap: false, transparent: true, opacity: .5 },
  })
}
