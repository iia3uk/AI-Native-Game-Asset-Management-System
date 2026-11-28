import assert from 'node:assert/strict'
import { verifyUnityBundle } from './unity-bundle.mjs'

export async function verifyUnitySpecular(webContents, waitFor, fixture) {
  await verifyUnityBundle(webContents, waitFor, fixture, { specular: true })
  const result = await webContents.executeJavaScript(`(async () => {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
    const response = await fetch('/api/index/search?q=Mesh-SpecularMesh')
    const { assets } = await response.json()
    const source = assets.find(asset => asset.name === 'Mesh-SpecularMesh.glb')
    const opened = await fetch('/api/index/assets/' + source.id + '/open', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: '{}' })
    const { folder, fileId } = await opened.json()
    const model = folder.resources.find(file => file.id === fileId)
    const { scene } = await new GLTFLoader().loadAsync(model.url)
    const values = {}
    scene.traverse(node => {
      if (!node.isMesh) return
      for (const material of [].concat(node.material)) {
        values[material.name] = {
          physical: material.isMeshPhysicalMaterial === true, reflectionMap: Boolean(material.specularColorMap),
          transparent: material.transparent, opacity: material.opacity, depthWrite: material.depthWrite,
        }
      }
    })
    return values
  })()`)
  assert.deepEqual(result, {
    SpecularMapped: { physical: true, reflectionMap: true, transparent: false, opacity: 1, depthWrite: true },
    SpecularFade: { physical: true, reflectionMap: false, transparent: true, opacity: .75, depthWrite: false },
  })
}
