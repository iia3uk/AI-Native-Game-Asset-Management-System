import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BackSide, BoxGeometry, BufferGeometry, Float32BufferAttribute, FrontSide, InstancedMesh,
  Layers, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { frameDirection } from '../public/preview/scene/framing.js'

const face = [-1, -1, 0, 0, 1, 0, 1, -1, 0]
const layers = new Layers()
const center = new Vector3()
const direction = (...meshes) => frameDirection(meshes.map(mesh => ({ mesh })), layers, center, 5)
const normalView = direction().toArray()

function triangle(positions = face) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  return new Mesh(geometry, new MeshBasicMaterial())
}

test('preview framing sees the authored front of back-facing, rotated and mirrored assets', () => {
  const mesh = triangle()
  assert.equal(direction(mesh).z, -1)
  mesh.scale.x = -1
  mesh.updateMatrixWorld()
  assert.equal(direction(mesh).z, -1)
  mesh.material.side = BackSide
  assert.deepEqual(direction(mesh).toArray(), normalView)
  mesh.material.side = FrontSide
  mesh.rotation.y = Math.PI / 2
  mesh.updateMatrixWorld()
  assert.ok(direction(mesh).x < -.99)
  mesh.geometry.dispose()
  mesh.material.dispose()
})

test('preview framing uses the active layers, material groups and draw range', () => {
  const mesh = triangle([...face, ...face.slice(6), ...face.slice(3, 6), ...face.slice(0, 3)])
  const front = mesh.material.clone()
  const back = mesh.material
  mesh.geometry.addGroup(0, 3, 0)
  mesh.geometry.addGroup(3, 3, 1)
  mesh.material = [back, front]
  assert.deepEqual(direction(mesh).toArray(), normalView)
  mesh.geometry.setDrawRange(0, 3)
  assert.equal(direction(mesh).z, -1)
  mesh.geometry.setDrawRange(0, 6)
  front.visible = false
  assert.equal(direction(mesh).z, -1)
  mesh.layers.set(5)
  assert.deepEqual(direction(mesh).toArray(), normalView)
  mesh.geometry.dispose()
  back.dispose()
  front.dispose()
})

test('volumetric models retain the standard viewing direction', () => {
  const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial())
  assert.deepEqual(direction(mesh).toArray(), normalView)
  mesh.geometry.dispose()
  mesh.material.dispose()
})

test('preview framing checks the pose of rendered instances', () => {
  const { geometry, material } = triangle()
  const mesh = new InstancedMesh(geometry, material, 2)
  mesh.setMatrixAt(1, new Matrix4().makeRotationY(Math.PI))
  assert.deepEqual(direction(mesh).toArray(), normalView)
  mesh.count = 1
  assert.equal(direction(mesh).z, -1)
  mesh.dispose()
  geometry.dispose()
  material.dispose()
})
