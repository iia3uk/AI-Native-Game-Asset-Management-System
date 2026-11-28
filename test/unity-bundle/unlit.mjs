import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { glb } from './materials.mjs'
import { embedded } from './pbr-materials.mjs'

const pbr = material => material.pbrMetallicRoughness
const asset = (report, name) => report.assets.find(row => row.name === name)
const loadJson = path => readFile(path, 'utf8').then(JSON.parse)
const unlit = 'KHR_materials_unlit'
const rgba = (model, material) => {
  const image = embedded(model, pbr(material).baseColorTexture)
  return [...image.rows.subarray(1, 1 + image.channels)]
}

export async function verifyUnlitBundle(root, source, query, family) {
  const original = await readFile(source)
  const meshName = family + 'UnlitMesh'
  const inspected = await query('unity-bundle', source, '--inspect')
  const originalMaterials = inspected.assets.filter(row => row.classId === 21)
  assert.equal(originalMaterials.length, family === 'Hdrp' ? 3 : 4)
  for (const { member, material } of originalMaterials) {
    assert.equal(material.profile, family.toLowerCase() + '-unlit')
    assert.ok(inspected.assets.some(row => row.member === member && row.classId === 48 && row.pathId === material.shader.pathId))
  }

  const result = await query('unity-bundle', source)
  assert.equal(result.status, 'completed')
  const manifest = await loadJson(join(result.output, 'manifest.json'))
  const mesh = asset(manifest, meshName)
  const model = glb(await readFile(join(result.output, mesh.artifact.path)))
  const { document } = model
  assert.ok(document.extensionsUsed.includes(unlit))
  const materials = Object.fromEntries(document.materials.map(row => [row.name, row]))
  for (const material of Object.values(materials)) {
    assert.deepEqual(material.extensions, { [unlit]: {} })
    assert.deepEqual([pbr(material).metallicFactor, pbr(material).roughnessFactor], [0, 1])
    assert.equal(material.normalTexture, undefined)
    assert.equal(material.emissiveTexture, undefined)
  }
  for (const primitive of document.meshes[0].primitives.filter(row => row.material !== undefined)) {
    assert.ok(Number.isInteger(primitive.attributes._UNITY_COLOR_0))
    assert.equal(primitive.attributes.COLOR_0, undefined)
  }

  const report = name => loadJson(join(result.output, asset(manifest, family + 'Unlit' + name).artifact.path))
  const cutout = materials[family + 'UnlitCutout']
  const fade = materials[family + 'UnlitAlpha']
  assert.deepEqual([cutout.alphaMode, fade.alphaMode], ['MASK', 'BLEND'])
  const binding = await report('Cutout')
  assert.equal(binding.shadingModel, 'unlit')
  assert.deepEqual(binding.textures.find(row => row.active).roles.map(role => role.role), ['baseColor', 'opacity'])
  assert.equal(binding.textures.find(row => row.active).texCoord, 0)
  if (family === 'Urp') {
    const solid = materials.UrpUnlitSolid
    assert.deepEqual(pbr(solid).baseColorFactor.map(value => Math.round(value * 1000)), [51, 214, 523, 1000])
    assert.equal(pbr(solid).baseColorTexture, undefined)
    assert.deepEqual([cutout.alphaCutoff, cutout.doubleSided, pbr(cutout).baseColorFactor[3]], [.4375, true, .75])
    assert.deepEqual(rgba(model, cutout), [100, 140, 200, 160])
    assert.deepEqual(pbr(cutout).baseColorTexture.extensions.KHR_texture_transform, { scale: [2, .5], offset: [.125, .25] })
    assert.equal(binding.textures.find(row => row.property === '_MainTex').active, false)
    assert.deepEqual(mesh.materialIssues, ['unsupported-alpha'])
    assert.equal(document.meshes[0].primitives[3].material, undefined)
    assert.equal((await report('Additive')).surface.issue, 'unsupported-alpha')
    assert.equal(pbr(fade).baseColorFactor[3], .5)
  } else if (family === 'Hdrp') {
    assert.deepEqual([cutout.alphaCutoff, cutout.doubleSided, pbr(cutout).baseColorFactor[3]], [.375, true, .75])
    assert.deepEqual(rgba(model, cutout), [63, 133, 201, 152])
    assert.deepEqual(pbr(cutout).baseColorTexture.extensions.KHR_texture_transform, { scale: [.5, 2], offset: [.25, -1.125] })
    assert.deepEqual(mesh.materialIssues, ['unlit-emission-unavailable'])
    const glow = await report('Glow')
    assert.deepEqual(glow.emissionColor, [2, .75, .25, 1])
    assert.equal(glow.textures.find(row => row.property === '_EmissiveColorMap').active, true)
    assert.equal(pbr(fade).baseColorFactor[3], .5)
  } else {
    assert.deepEqual(pbr(materials.BuiltinUnlitSolid).baseColorFactor.map(value => Math.round(value * 1000)), [51, 214, 523, 1000])
    assert.equal(materials.BuiltinUnlitTexture.alphaMode, undefined)
    assert.deepEqual(rgba(model, materials.BuiltinUnlitTexture), [69, 119, 220, 112])
    assert.equal(cutout.alphaCutoff, .375)
    assert.deepEqual(rgba(model, cutout), [80, 160, 210, 128])
    assert.deepEqual(rgba(model, fade), [33, 44, 55, 96])
    assert.deepEqual(pbr(fade).baseColorTexture.extensions.KHR_texture_transform, { scale: [.5, 2], offset: [.25, -1.125] })
    assert.equal(mesh.materialPreview, 'bound')
  }

  const { job } = await query('package-import', source)
  const destination = join(root, 'export')
  await mkdir(destination)
  const args = ['package-export', job.id, destination, '--asset', String(manifest.assets.indexOf(mesh))]
  const plan = await query(...args)
  assert.deepEqual([plan.assets, plan.unresolved], [8, 0])
  const exported = await query(...args, '--plan-key', plan.key)
  assert.deepEqual(await readFile(join(exported.directory, mesh.artifact.path)), await readFile(join(result.output, mesh.artifact.path)))
  assert.equal((await query('unity-bundle', source)).reused, true)
  assert.deepEqual(await readFile(source), original)
}
