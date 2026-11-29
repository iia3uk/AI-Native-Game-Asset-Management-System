import test from 'node:test'
import assert from 'node:assert/strict'
import { fabGltfDependency } from '../public/preview/loaders/fab-gltf-resources.js'

test('Fab glTF dependencies stay within the selected pack and origin', () => {
  const origin = 'http://127.0.0.1:4567'
  const file = { ext: 'gltf', preview: '/files/Unpacked/40316b39-cf17-48c8-814b-059dbe6e7cee/stage/Models/model.gltf' }
  const allow = path => fabGltfDependency(file, new URL(path, origin), origin)
  assert.equal(allow('/files/Unpacked/40316b39-cf17-48c8-814b-059dbe6e7cee/stage/Models/model.bin'), true)
  assert.equal(allow('/files/Unpacked/40316b39-cf17-48c8-814b-059dbe6e7cee/stage/Textures/color.png'), true)
  assert.equal(allow('/files/Unpacked/001d83fe-9594-42c5-a93e-3b277f74863d/secret.bin'), false)
  assert.equal(allow('https://example.com/files/Unpacked/40316b39-cf17-48c8-814b-059dbe6e7cee/stage/model.bin'), false)
  assert.equal(allow('/files/Unpacked/40316b39-cf17-48c8-814b-059dbe6e7cee/stage/model.bin?x=1'), false)
  assert.equal(fabGltfDependency({ ...file, ext: 'fbx' }, new URL(file.preview, origin), origin), false)
})
