import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { glb } from './materials.mjs'
import { embedded } from './pbr-materials.mjs'

const loadJson = path => readFile(path, 'utf8').then(JSON.parse)
const asset = (report, name) => report.assets.find(row => row.name === name)
const sample = image => [...image.rows.subarray(1, 1 + image.channels)]

export async function verifySpecularBundle(root, source, query) {
  const before = await readFile(source)
  const report = await query('unity-bundle', source, '--inspect')
  const { material } = asset(report, 'SpecularMapped')
  assert.equal(material.profile, 'standard-specular')
  assert.equal(material.shaderName, 'Standard (Specular setup)')
  assert.deepEqual(material.keywords, ['_SPECGLOSSMAP'])
  assert.deepEqual(material.specularColor, [1, 0, 0, 1])
  assert.ok(report.assets.some(row => row.classId === 48 && row.pathId === material.shader.pathId))

  const result = await query('unity-bundle', source)
  const manifest = await loadJson(join(result.output, 'manifest.json'))
  const mesh = asset(manifest, 'SpecularMesh')
  assert.equal(mesh.materialPreview, 'bound', JSON.stringify(mesh.materialIssues))
  assert.deepEqual(mesh.materialChannels, ['baseColor', 'specular', 'roughness'])
  const model = glb(await readFile(join(result.output, mesh.artifact.path)))
  assert.ok(model.document.extensionsUsed.includes('KHR_materials_specular'))
  const [mapped, faded] = model.document.meshes[0].primitives.map(row => model.document.materials[row.material])
  const extension = mapped.extensions.KHR_materials_specular
  assert.deepEqual(extension.specularColorFactor, [25, 25, 25])
  assert.deepEqual(sample(embedded(model, extension.specularColorTexture)), [65, 110, 170, 208])
  assert.deepEqual(extension.specularColorTexture.extensions.KHR_texture_transform,
    { scale: [2, .5], offset: [.25, .375] })
  assert.deepEqual(sample(embedded(model, mapped.pbrMetallicRoughness.metallicRoughnessTexture)), [255, 151, 255])
  assert.deepEqual([mapped.pbrMetallicRoughness.metallicFactor, mapped.pbrMetallicRoughness.roughnessFactor], [0, 1])
  assert.equal(faded.alphaMode, 'BLEND')
  assert.equal(faded.pbrMetallicRoughness.baseColorFactor[3], .75)
  assert.equal(faded.pbrMetallicRoughness.roughnessFactor, .75)
  assert.deepEqual(sample(embedded(model, faded.pbrMetallicRoughness.baseColorTexture)), [30, 100, 225, 128])
  const { specularColorFactor } = faded.extensions.KHR_materials_specular
  assert.deepEqual(specularColorFactor.map(value => Math.round(value * 1e4)), [8276, 33217, 150957])
  assert.equal(faded.extensions.KHR_materials_specular.specularColorTexture, undefined)

  const mappedReport = await loadJson(join(result.output, asset(manifest, 'SpecularMapped').artifact.path))
  const binding = mappedReport.textures.find(row => row.property === '_SpecGlossMap')
  assert.deepEqual([binding.status, binding.active, binding.target.colorSpace], ['resolved', true, 'srgb'])
  assert.deepEqual(binding.roles.map(({ role, channels }) => [role, channels]), [['specular', 'rgb'], ['roughness', 'a']])
  const invalid = await loadJson(join(result.output, asset(manifest, 'InvalidBlend').artifact.path))
  assert.deepEqual(invalid.surface, { mode: 2, alphaMode: null, issue: 'unsupported-alpha' })
  const transparentMesh = asset(manifest, 'TransparentMesh')
  assert.equal(transparentMesh.materialPreview, 'partial')
  assert.deepEqual(transparentMesh.materialIssues, ['transparent-specular-approximation', 'unsupported-alpha'])
  const transparent = glb(await readFile(join(result.output, transparentMesh.artifact.path))).document
  assert.equal(transparent.materials.length, 1)
  assert.equal(transparent.materials[0].alphaMode, 'BLEND')
  assert.equal(transparent.meshes[0].primitives[1].material, undefined)

  const { job } = await query('package-import', source)
  const destination = join(root, 'export')
  await mkdir(destination)
  const options = ['package-export', job.id, destination, '--asset', String(manifest.assets.indexOf(mesh))]
  const plan = await query(...options)
  assert.deepEqual([plan.assets, plan.unresolved], [6, 0])
  const exported = await query(...options, '--plan-key', plan.key)
  assert.deepEqual(await readFile(join(exported.directory, mesh.artifact.path)), await readFile(join(result.output, mesh.artifact.path)))
  assert.equal((await query('unity-bundle', source)).reused, true)
  assert.deepEqual(await readFile(source), before)
}
