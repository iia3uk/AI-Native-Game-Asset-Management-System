import assert from 'node:assert/strict'
import { readIndexedMaterials, withIndexedGlb } from './indexed-materials.mjs'
import { verifyUnityBundle } from './unity-bundle.mjs'

export async function verifyUnityUnlit(webContents, waitFor, fixture) {
  await verifyUnityBundle(webContents, waitFor, fixture, { unlit: true })
  const name = 'Mesh-UrpUnlitMesh'
  const materials = await readIndexedMaterials(webContents, name, material => ({
    unlit: material.isMeshBasicMaterial === true, alphaTest: material.alphaTest,
    side: material.side, transparent: material.transparent, opacity: material.opacity,
  }))
  assert.deepEqual(materials.UrpUnlitCutout, { unlit: true, alphaTest: .4375, side: 2, transparent: false, opacity: .75 })
  assert.deepEqual(materials.UrpUnlitAlpha, { unlit: true, alphaTest: 0, side: 0, transparent: true, opacity: .5 })
  const pixels = await withIndexedGlb(webContents, name, compareLighting)
  assert.notDeepEqual(pixels.litDark, pixels.litBright)
  assert.deepEqual(pixels.dark, pixels.bright)
  assert.deepEqual(pixels.dark, [13, 55, 133, 255])
}

async function compareLighting(imported) {
  const THREE = await import('three')
  let unlit
  imported.traverse(node => {
    if (node.isMesh && node.material?.name === 'UrpUnlitSolid') unlit = node.material
  })
  const renderer = new THREE.WebGLRenderer()
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 10)
  camera.position.z = 3
  const light = new THREE.DirectionalLight(0xffffff, 0)
  light.position.set(0, 0, 2)
  const geometry = new THREE.PlaneGeometry(2, 2)
  const mesh = new THREE.Mesh(geometry, unlit)
  const control = new THREE.MeshStandardMaterial({ color: unlit.color })
  scene.add(mesh, light)
  const target = new THREE.WebGLRenderTarget(8, 8)
  try {
    renderer.setRenderTarget(target)
    const dark = pixel(0)
    const bright = pixel(6)
    mesh.material = control
    return { dark, bright, litDark: pixel(0), litBright: pixel(6) }
  } finally {
    renderer.setRenderTarget(null)
    target.dispose()
    control.dispose()
    geometry.dispose()
    renderer.dispose()
  }

  function pixel(intensity) {
    const bytes = new Uint8Array(4)
    light.intensity = intensity
    renderer.render(scene, camera)
    renderer.readRenderTargetPixels(target, 4, 4, 1, 1, bytes)
    return Array.from(bytes)
  }
}
