import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { packageRecovery } from '../core/packages/fidelity/recovery.mjs'

const sha256 = 'f'.repeat(64)
const docs = data => ({ data, text: JSON.stringify(data) })
const recovery = (format, assets, data, options = {}) => {
  const dependencies = docs(data)
  const manifest = { dependenciesSha256: createHash('sha256').update(dependencies.text).digest('hex'), ...options.manifest }
  return packageRecovery({ format, assets, archive: options.archive ?? false, manifest }, dependencies)
}

test('recovery separates native preservation, dependency gaps and destructive eligibility', () => {
  const asset = { id: 'asset', status: 'converted', output: 'Source/Mesh.uasset', hash: sha256,
    exports: [{ status: 'converted', path: 'Previews/Mesh.glb', sha256 }] }
  const intact = recovery('unreal-asset', [asset], { dependencies: [] })(asset)
  assert.deepEqual(intact, {
    processing: 'converted', fidelity: 'original-preserved', original: 'recorded', cleanup: 'requires-review',
  })
  const missing = recovery('unreal-asset', [asset], { dependencies: [{ source: asset.id, target: 'texture', status: 'missing' }] })(asset)
  assert.deepEqual(missing, {
    processing: 'converted', fidelity: 'dependencies-missing', original: 'recorded', cleanup: 'not-eligible',
  })
  const tampered = recovery('unreal-asset', [asset], { dependencies: [] },
    { manifest: { dependenciesSha256: '0'.repeat(64) } })(asset)
  assert.equal(tampered.cleanup, 'not-eligible')
  assert.equal(recovery('unreal-project', [asset], { dependencies: [] })(asset).cleanup, 'protected')
})

test('fidelity keeps a derivative or an IoStore chunk distinct from a verified original', () => {
  const converted = { status: 'converted', artifact: { status: 'converted', path: 'Previews/Mesh.glb', sha256,
    issues: ['missing-uv'] } }
  const result = recovery('unityfs', [converted], { entries: [] })(converted)
  assert.deepEqual(result, {
    processing: 'converted', fidelity: 'converted-with-limitations', original: 'unverified', cleanup: 'eligible-for-archive',
  })
  const chunk = { id: 'chunk', status: 'extracted', artifact: {
    status: 'extracted', role: 'iostore-package-chunk', path: 'Source/mesh.bin', sha256,
  } }
  assert.deepEqual(recovery('unreal-iostore', [chunk], { entries: [] }, { archive: true })(chunk), {
    processing: 'extracted', fidelity: 'partially-extracted', original: 'native-fragment', cleanup: 'eligible-for-archive',
  })
  const blocked = { status: 'requires-engine', output: 'Source/model.asset', hash: sha256 }
  assert.deepEqual(recovery('unity-project', [blocked], { dependencies: [] })(blocked), {
    processing: 'requires-engine', fidelity: 'requires-engine', original: 'recorded', cleanup: 'protected',
  })
})
