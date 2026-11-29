import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, posix } from 'node:path'
import { checkedPath } from '../../files/asset-files.mjs'
import { IndexConflictError } from '../../index/index-errors.mjs'
import { verifyExportDestination } from '../../packages/export/plan.mjs'
import { readModel } from './gltf.mjs'
import { collisionText, tileSourceText } from './components.mjs'
import { collisionObjectText } from './collision/shapes.mjs'
import { collisionMeshGlb } from './collision/mesh.mjs'
import { baseProfile, pbrProfile } from './bob.mjs'
import { defoldTextureProfile } from './platforms.mjs'
import { restoreViewerMaterials } from './unreal-materials.mjs'
import { generatedResourceLimit } from './limits.mjs'

const quote = JSON.stringify
const id = value => value.replaceAll('-', '')

export function defoldLayout(folder, collectionId, entries) {
  const hasModels = entries.some(entry => entry.entry && ['glb', 'gltf'].includes(entry.source.ext))
  return { profile: baseProfile, collection: folder + '/collections/' + id(collectionId) + '.collection',
    compatibility: 'bob-not-run', ...(hasModels && { modelResourceVersion: 5 }) }
}

function modelText(entry, model, animations, defaultAnimation, resource, usePbr) {
  const material = '/builtins/materials/' + (usePbr ? 'gltf' : 'model') + (model.skinned ? '_skinned' : '') + '.material'
  let text = 'mesh: ' + resource(entry) + '\n'
  if (model.skinned) text += 'skeleton: ' + resource(entry) + '\n'
  if (animations) text += 'animations: ' + resource(animations) + '\n'
  if (defaultAnimation) text += 'default_animation: ' + quote(defaultAnimation) + '\n'
  for (const { name, bindings } of model.materials) {
    const textures = bindings.map(({ sampler, texture }) =>
      ' textures { sampler: ' + quote(sampler) + ' texture: ' + resource(texture) + ' }')
    text += 'materials { name: ' + quote(name) + ' material: ' + quote(material) + textures.join('') + ' }\n'
  }
  // Supply a default for glTF meshes with no authored material.
  if (!model.materials.length) text += 'material: ' + quote(material) + '\n'
  return text
}

async function buildObject(entry, stage, base, emit, writeTexture, resource, usePbr, signal) {
  const ext = entry.source.ext
  const name = posix.basename(entry.entry, posix.extname(entry.entry))
  switch (ext) {
    case 'gltf':
    case 'glb': {
      if (entry.unrealMaterials?.length) {
        entry = await restoreViewerMaterials(stage, entry, base + 'material-bound.gltf', emit)
      }
      const meshName = posix.basename(entry.entry, posix.extname(entry.entry))
      const preparedScene = base + 'prepared/' + meshName + '.gltf'
      const model = await readModel(stage, entry, { writeTexture, usePbr, preparedScene, emit, signal })
      const { skinWeights, animationSamples, tangentVectors, normalAccessors, positionBounds } = model.prepared ?? {}
      const mesh = model.prepared ? preparedScene : entry.entry
      // In Bob 1.14 an animationset keeps just the longest clip from each source.
      const animations = model.clipCount === 1 ? await emit('asset.animationset', 'animations { animation: ' +
        resource(mesh) + ' }\n') : model.clipCount > 1 ? mesh : null
      const defaultAnimation = model.clipCount === 1 ? meshName : null
      const component = await emit('asset.model', modelText(mesh, model, animations, defaultAnimation, resource, usePbr))
      const { shapes, box } = entry.defold ?? {}
      const meshScenes = new Map()
      for (const [index, shape] of (shapes ?? []).entries()) {
        if (shape.type === 'mesh') meshScenes.set(index, resource(await emit('collision-' + (index + 1) + '.glb', collisionMeshGlb(shape))))
      }
      const collider = shapes ? collisionObjectText(shapes, meshScenes) : box && collisionText(box)
      const collision = collider && await emit('asset.collisionobject', collider)
      return { component, type: 'model', ...(animations && { animations }), ...(defaultAnimation && { defaultAnimation }),
        ...(collision && { collision }), ...(shapes && { collisionShapeCount: shapes.length }),
        ...(entry.unrealMaterials?.length && { restoredMaterialSlots: entry.unrealMaterials.length }),
        ...(skinWeights && { skinWeights }),
        ...(animationSamples && { animationSamples }),
        ...(tangentVectors && { tangentVectors }),
        ...(normalAccessors && { normalAccessors }),
        ...(positionBounds && { positionBounds }),
        skinned: model.skinned, clipCount: model.clipCount,
        limitations: model.limitations }
    }
    case 'png':
    case 'jpg':
    case 'jpeg': {
      const atlas = await emit('asset.atlas', 'images { image: ' + resource(entry.entry) + ' }\n')
      const tilesource = entry.defold?.tile && await emit('asset.tilesource',
        tileSourceText(resource(entry.entry), entry.defold.tile))
      const component = await emit('asset.sprite', 'default_animation: ' + quote(tilesource ? 'tile' : name) +
        '\ntextures { sampler: "tex0" texture: ' + resource(tilesource ?? atlas) + ' }\n')
      return { component, type: 'sprite', atlas, ...(tilesource && { tilesource }) }
    }
    case 'wav':
    case 'ogg':
      return { component: await emit('asset.sound', 'sound: ' + resource(entry.entry) + '\n'), type: 'sound' }
    default: throw new Error('Unknown Defold source format.')
  }
}

export async function writeDefoldResources(stage, manifest, signal, prefix = '') {
  const files = []
  const objects = []
  const resource = path => quote('/' + prefix + path)
  let bytes = 0
  const emit = async (path, value, digest) => {
    signal.throwIfAborted()
    const data = Buffer.isBuffer(value) ? value : Buffer.from(value)
    bytes += data.length
    if (bytes > generatedResourceLimit || files.length >= 2000) throw new IndexConflictError('Превышен лимит ресурсов Defold.')
    await verifyExportDestination(stage)
    const target = join(stage.path, path)
    await mkdir(dirname(target), { recursive: true })
    if (!await checkedPath(stage.path, dirname(target))) throw new IndexConflictError('Путь экспорта Defold изменился.')
    await writeFile(target, data, { flag: 'wx', signal })
    files.push({ path, size: data.length, sha256: digest ?? createHash('sha256').update(data).digest('hex') })
    return path
  }
  const textures = new Set()
  const writeTexture = async (ext, data) => {
    const digest = createHash('sha256').update(data).digest('hex')
    const path = manifest.folder + '/shared-textures/' + digest + '.' + ext
    if (!textures.has(path)) {
      await emit(path, data, digest)
      textures.add(path)
    }
    return path
  }
  let collection = 'name: "AssetViewer"\n'
  for (const entry of manifest.entries.filter(item => item.entry)) {
    const sourceId = entry.source.id
    const base = manifest.folder + '/objects/' + id(sourceId) + '/'
    const write = (name, value) => emit(base + name, value)
    const object = await buildObject(entry, stage.path, base, write, writeTexture, resource,
      manifest.native.profile === pbrProfile, signal)
    const component = (id, path) => 'components { id: ' + quote(id) + ' component: ' + resource(path) + ' }\n'
    const prototype = await write('asset.go', component(object.type, object.component) +
      (object.collision ? component('collision', object.collision) : ''))
    const position = objects.length
    const spaced = object.type === 'sprite' ? 96 : 3
    collection += 'instances { id: ' + quote('asset_' + id(sourceId)) + ' prototype: ' +
      resource(prototype) + ' position { x: ' + position % 6 * spaced + ' y: ' +
      Math.floor(position / 6) * spaced + ' } }\n'
    objects.push({ sourceId, prototype, ...object })
  }
  await emit(manifest.native.collection, collection)
  if (manifest.native.texturePreset) {
    const profile = defoldTextureProfile(manifest.native.texturePreset, prefix + manifest.folder, manifest.native.textureMaxEdge)
    if (!profile) throw new Error('Unknown Defold texture profile.')
    await emit(manifest.native.textureProfiles, profile)
  }
  return { ...manifest.native, objects, files }
}
