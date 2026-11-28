import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { glb } from './materials.mjs'
import { embedded } from './pbr-materials.mjs'

const asset = (report, name) => report.assets.find(row => row.name === name)
const loadJson = path => readFile(path, 'utf8').then(JSON.parse)
const sample = image => [...image.rows.subarray(1, 1 + image.channels)]

export async function verifyUrpBundle(root, source, query) {
  const original = await readFile(source)
  const report = await query('unity-bundle', source, '--inspect')
  const { material } = asset(report, 'UrpCutout')
  assert.deepEqual([material.profile, material.shaderName], ['urp-lit', 'Universal Render Pipeline/Lit'])
  assert.ok(report.assets.some(row => row.classId === 48 && row.pathId === material.shader.pathId))
  assert.deepEqual(material.keywords, ['_ALPHATEST_ON', '_EMISSION', '_METALLICSPECGLOSSMAP', '_NORMALMAP', '_OCCLUSIONMAP'])
  assert.deepEqual(material.baseColor, [1, 1, 1, .75])
  assert.deepEqual(material.baseTransform, { scale: [2, .5], offset: [.125, .25] })

  const result = await query('unity-bundle', source)
  const manifest = await loadJson(join(result.output, 'manifest.json'))
  const mesh = asset(manifest, 'UrpLitMesh')
  assert.equal(mesh.materialPreview, 'bound', JSON.stringify(mesh.materialIssues))
  const model = glb(await readFile(join(result.output, mesh.artifact.path)))
  const [clipped, specular] = model.document.meshes[0].primitives.map(row => model.document.materials[row.material])
  assert.deepEqual([clipped.name, specular.name], ['UrpCutout', 'UrpSpecular'])
  assert.deepEqual([clipped.alphaMode, clipped.alphaCutoff, clipped.doubleSided], ['MASK', .4375, true])
  const pbr = clipped.pbrMetallicRoughness
  assert.equal(pbr.baseColorFactor[3], .75)
  assert.deepEqual(sample(embedded(model, pbr.baseColorTexture)), [80, 150, 210, 128])
  assert.deepEqual(sample(embedded(model, pbr.metallicRoughnessTexture)), [255, 159, 64])
  assert.deepEqual(sample(embedded(model, clipped.occlusionTexture)), [57, 57, 57])
  assert.equal(clipped.occlusionTexture.strength, .25)
  assert.deepEqual(clipped.emissiveFactor, [1, .25, .125])
  assert.equal(clipped.extensions.KHR_materials_emissive_strength.emissiveStrength, 2)
  assert.deepEqual(sample(embedded(model, clipped.emissiveTexture)), [56, 80, 26, 255])
  for (const info of [pbr.baseColorTexture, pbr.metallicRoughnessTexture, clipped.normalTexture,
    clipped.occlusionTexture, clipped.emissiveTexture]) {
    assert.deepEqual(info.extensions.KHR_texture_transform, { scale: [2, .5], offset: [.125, .25] })
    const { sampler } = model.document.textures[info.index]
    assert.deepEqual(model.document.samplers[sampler], { minFilter: 9728, magFilter: 9728, wrapS: 33071, wrapT: 33648 })
  }

  const specularExtension = specular.extensions.KHR_materials_specular
  assert.deepEqual(specularExtension.specularColorFactor, [25, 25, 25])
  assert.deepEqual(sample(embedded(model, specularExtension.specularColorTexture)), [70, 110, 190, 240])
  assert.equal(specular.pbrMetallicRoughness.metallicFactor, 0)
  assert.deepEqual(sample(embedded(model, specular.pbrMetallicRoughness.metallicRoughnessTexture)), [255, 183, 255])
  const specularReport = await loadJson(join(result.output, asset(manifest, 'UrpSpecular').artifact.path))
  for (const slot of ['_MainTex', '_MetallicGlossMap']) {
    assert.equal(specularReport.textures.find(binding => binding.property === slot).active, false)
  }
  assert.deepEqual(specularReport.textures.find(binding => binding.property === '_SpecGlossMap').roles.map(role => role.role), ['specular'])
  assert.deepEqual(specularReport.textures.find(binding => binding.property === '_BaseMap').roles.map(role => role.role),
    ['baseColor', 'roughness'])

  const transparent = asset(manifest, 'UrpTransparentMesh')
  assert.equal(transparent.materialPreview, 'partial')
  assert.deepEqual(transparent.materialIssues, ['unsupported-alpha'])
  const transparentGlb = glb(await readFile(join(result.output, transparent.artifact.path)))
  assert.equal(transparentGlb.document.materials.length, 1)
  const [fade] = transparentGlb.document.materials
  assert.deepEqual([fade.name, fade.alphaMode, fade.pbrMetallicRoughness.baseColorFactor[3]], ['UrpFade', 'BLEND', .5])
  assert.deepEqual(sample(embedded(transparentGlb, fade.pbrMetallicRoughness.baseColorTexture)), [25, 103, 241, 160])
  assert.equal(transparentGlb.document.meshes[0].primitives[1].material, undefined)
  const multiply = await loadJson(join(result.output, asset(manifest, 'UrpMultiply').artifact.path))
  assert.deepEqual(multiply.surface, { surface: 1, blend: 3, alphaMode: null, issue: 'unsupported-alpha' })

  const { job } = await query('package-import', source)
  const destination = join(root, 'export')
  await mkdir(destination)
  const args = ['package-export', job.id, destination, '--asset', String(manifest.assets.indexOf(mesh))]
  const plan = await query(...args)
  assert.deepEqual([plan.assets, plan.unresolved], [10, 0])
  const exported = await query(...args, '--plan-key', plan.key)
  assert.deepEqual(await readFile(join(exported.directory, mesh.artifact.path)), await readFile(join(result.output, mesh.artifact.path)))
  assert.equal((await query('unity-bundle', source)).reused, true)
  assert.deepEqual(await readFile(source), original)
}
