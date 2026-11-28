import assert from 'node:assert/strict'
import { readIndexedMaterials } from './indexed-materials.mjs'
import { verifyUnityBundle } from './unity-bundle.mjs'

export async function verifyUnityStandardDetail(webContents, waitFor, fixture) {
  await verifyUnityBundle(webContents, waitFor, fixture, { expected: {
    name: 'StandardDetailMesh',
    triangles: '5 треугольников',
    report: ['Цвет детализации Standard запечён в предположении линейного режима Unity',
      'Карты детализации используют несовместимые UV', 'детализация цвета', 'детализация нормалей'],
  } })
  const values = await readIndexedMaterials(webContents, 'Mesh-StandardDetailMesh', material => ({
    alphaTest: material.alphaTest, opacity: material.opacity, colorUv: material.map?.channel ?? null,
    normalUv: material.normalMap?.channel ?? null,
  }))
  assert.deepEqual(values.StandardDetailLayered, { alphaTest: .4375, opacity: .75, colorUv: 0, normalUv: 0 })
  assert.deepEqual(values.StandardDetailStandalone, { alphaTest: 0, opacity: 1, colorUv: 1, normalUv: null })
  assert.deepEqual(values.StandardDetailNormalOnly, { alphaTest: 0, opacity: 1, colorUv: null, normalUv: 0 })
}
