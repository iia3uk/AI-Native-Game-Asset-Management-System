import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { encodeGlb } from '../../core/conversion/glb.mjs'

async function renderOneSidedMesh(path) {
  const { Vector3, WebGLRenderTarget } = await import('three')
  const { ModelStage } = await import('/preview/stage.js')
  const response = await fetch('/api/folder', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }) })
  if (!response.ok) throw new Error(await response.text())
  const folder = await response.json()
  const stage = new ModelStage(document.createElement('div'))
  const { renderer, camera, controls } = stage
  renderer.setAnimationLoop(null)
  stage.observer.disconnect()
  stage.grid.visible = false
  const target = new WebGLRenderTarget(96, 96)
  try {
    const file = folder.resources.find(item => item.name === 'OneSided.glb')
    const report = await stage.load(file, folder.resources)
    renderer.setRenderTarget(target)
    function paintedPixels() {
      renderer.render(stage.scene, camera)
      const pixels = new Uint8Array(96 * 96 * 4)
      renderer.readRenderTargetPixels(target, 0, 0, 96, 96, pixels)
      let painted = 0
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] > 120 && pixels[i + 3] > 220) painted++
      }
      return painted
    }
    const fitted = paintedPixels()
    camera.position.sub(controls.target).negate().add(controls.target)
    camera.lookAt(controls.target)
    const back = paintedPixels()
    stage.showPart(0)
    const part = paintedPixels()
    const facing = camera.getWorldDirection(new Vector3()).z
    return { triangles: report.triangles, fitted, back, part, facing, side: stage.parts.meshes[0].mesh.material.side }
  } finally {
    renderer.setRenderTarget(null)
    target.dispose()
    stage.clear()
    stage.scene.environment.dispose()
    controls.dispose()
    renderer.dispose()
  }
}

export async function verifyPreviewFraming(webContents, root) {
  await mkdir(root)
  const positions = Buffer.from(Float32Array.of(-1, -1, 0, 0, 1, 0, 1, -1, 0).buffer)
  const doc = {
    asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ extensions: { KHR_materials_unlit: {} }, pbrMetallicRoughness: { baseColorFactor: [1, .04, .02, 1] } }],
    extensionsUsed: ['KHR_materials_unlit'],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-1, -1, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteLength: positions.length }],
    buffers: [{ byteLength: positions.length }],
  }
  await writeFile(join(root, 'OneSided.glb'), encodeGlb(doc, [positions], positions.length))
  const result = await webContents.executeJavaScript('(' + renderOneSidedMesh.toString() + ')(' + JSON.stringify(root) + ')')
  assert.equal(result.triangles, 1)
  assert.ok(result.fitted > 400, JSON.stringify(result))
  assert.equal(result.back, 0, JSON.stringify(result))
  assert.ok(result.part > 400 && result.facing > .9, JSON.stringify(result))
  assert.equal(result.side, 0)
  console.log('Desktop framing: painted the authored front on open and part selection, and culled the back.')
}
