import assert from 'node:assert/strict'
import { readIndexedMaterials } from './indexed-materials.mjs'
import { verifyUnityBundle } from './unity-bundle.mjs'

export async function verifyUnitySpecular(webContents, waitFor, fixture) {
  await verifyUnityBundle(webContents, waitFor, fixture, { specular: true })
  const result = await readIndexedMaterials(webContents, 'Mesh-SpecularMesh')
  assert.deepEqual(result, {
    SpecularMapped: { physical: true, reflectionMap: true, transparent: false, opacity: 1, depthWrite: true },
    SpecularFade: { physical: true, reflectionMap: false, transparent: true, opacity: .75, depthWrite: false },
  })
}
