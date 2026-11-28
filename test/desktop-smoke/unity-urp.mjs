import assert from 'node:assert/strict'
import { readIndexedMaterials } from './indexed-materials.mjs'
import { verifyUnityBundle } from './unity-bundle.mjs'

export async function verifyUnityUrp(webContents, waitFor, fixture) {
  await verifyUnityBundle(webContents, waitFor, fixture, { urp: true })
  const lit = await readIndexedMaterials(webContents, 'Mesh-UrpLitMesh', material => ({
    alphaTest: material.alphaTest, side: material.side,
    maps: ['map', 'normalMap', 'aoMap', 'emissiveMap', 'metalnessMap', 'roughnessMap', 'specularColorMap']
      .filter(name => material[name]),
  }))
  assert.deepEqual(lit.UrpCutout, {
    alphaTest: .4375, side: 2, maps: ['map', 'normalMap', 'aoMap', 'emissiveMap', 'metalnessMap', 'roughnessMap'],
  })
  assert.ok(lit.UrpSpecular.maps.includes('specularColorMap'))
  const transparent = await readIndexedMaterials(webContents, 'Mesh-UrpTransparentMesh')
  assert.deepEqual(transparent.UrpFade, {
    physical: false, reflectionMap: false, transparent: true, opacity: .5, depthWrite: false,
  })
}
