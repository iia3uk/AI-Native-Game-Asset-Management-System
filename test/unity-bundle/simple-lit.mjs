import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { glb } from './materials.mjs'
import { embedded } from './pbr-materials.mjs'

const asset = (report, name) => report.assets.find(row => row.name === name)
const loadJson = path => readFile(path, 'utf8').then(JSON.parse)
const sample = image => [...image.rows.subarray(1, 1 + image.channels)]
const specular = material => material.extensions.KHR_materials_specular
const pbr = material => material.pbrMetallicRoughness

export async function verifySimpleLitBundle(root, source, query) {
  const original = await readFile(source)
  const inspected = await query('unity-bundle', source, '--inspect')
  const { material } = asset(inspected, 'SimpleCutout')
  assert.deepEqual([material.profile, material.shaderName], ['urp-simple-lit', 'Universal Render Pipeline/Simple Lit'])
  assert.ok(inspected.assets.some(row => row.classId === 48 && row.pathId === material.shader.pathId))
  assert.deepEqual(material.specularColor, [.5, .25, 1, .5])
  assert.deepEqual(material.keywords, ['_ALPHATEST_ON', '_EMISSION', '_NORMALMAP', '_SPECGLOSSMAP'])
  assert.ok(asset(inspected, 'SimpleSourceAlpha').material.keywords.includes('_GLOSSINESS_FROM_BASE_ALPHA'))

  const result = await query('unity-bundle', source)
  const manifest = await loadJson(join(result.output, 'manifest.json'))
  const mesh = asset(manifest, 'SimpleLitMesh')
  assert.equal(mesh.materialPreview, 'partial')
  assert.deepEqual(mesh.materialIssues, ['simple-lit-lighting-approximation'])
  const model = glb(await readFile(join(result.output, mesh.artifact.path)))
  const [cutout, sourceAlpha, fade] = model.document.meshes[0].primitives.map(row => model.document.materials[row.material])
  assert.deepEqual([cutout.name, sourceAlpha.name, fade.name], ['SimpleCutout', 'SimpleSourceAlpha', 'SimpleFade'])
  assert.deepEqual([cutout.alphaMode, cutout.alphaCutoff, cutout.doubleSided], ['MASK', .375, true])
  assert.equal(pbr(cutout).baseColorFactor[3], .875)
  assert.deepEqual(sample(embedded(model, pbr(cutout).baseColorTexture)), [42, 126, 210, 144])
  assert.deepEqual(sample(embedded(model, pbr(cutout).metallicRoughnessTexture)), [255, 175, 255])
  assert.deepEqual(sample(embedded(model, specular(cutout).specularColorTexture)), [70, 130, 190, 160])
  assert.deepEqual(specular(cutout).specularColorFactor.map(value => Math.round(value * 1000)), [5351, 1272, 25000])
  assert.deepEqual(sample(embedded(model, cutout.normalTexture)), [155, 91, 247])
  assert.equal(cutout.extensions.KHR_materials_emissive_strength.emissiveStrength, 2)
  for (const map of [pbr(cutout).baseColorTexture, pbr(cutout).metallicRoughnessTexture,
    specular(cutout).specularColorTexture, cutout.normalTexture, cutout.emissiveTexture]) {
    assert.deepEqual(map.extensions.KHR_texture_transform, { scale: [2, .5], offset: [.125, .25] })
  }

  assert.deepEqual([sourceAlpha.alphaMode, sourceAlpha.alphaCutoff, pbr(sourceAlpha).baseColorFactor[3]], ['MASK', .25, .75])
  assert.deepEqual(sample(embedded(model, pbr(sourceAlpha).baseColorTexture)), [112, 34, 210, 192])
  assert.deepEqual(sample(embedded(model, pbr(sourceAlpha).metallicRoughnessTexture)), [255, 111, 255])
  assert.deepEqual(specular(sourceAlpha).specularColorFactor.map(value => Math.round(value * 1000)), [1272, 5351, 25000])
  const alphaReport = await loadJson(join(result.output, asset(manifest, 'SimpleSourceAlpha').artifact.path))
  assert.deepEqual(alphaReport.textures.find(row => row.property === '_BaseMap').roles.map(role => role.role),
    ['baseColor', 'roughness', 'opacity'])

  assert.deepEqual([fade.alphaMode, pbr(fade).baseColorFactor[3], pbr(fade).metallicFactor], ['BLEND', .5, 0])
  assert.deepEqual(specular(fade), { specularFactor: 0 })
  const fadeReport = await loadJson(join(result.output, asset(manifest, 'SimpleFade').artifact.path))
  assert.equal(fadeReport.textures.find(row => row.property === '_SpecGlossMap').active, false)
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
