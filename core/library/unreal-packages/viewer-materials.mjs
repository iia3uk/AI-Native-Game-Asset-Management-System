import { posix } from 'node:path'
import { readBoundedText } from '../../files/asset-files.mjs'
import { viewerMaterialProperties, viewerMaterialSlots } from '../../materials/unreal/viewer-properties.mjs'
import { isViewerGltf } from '../../conversion/unreal/viewer/actorx/skeleton.mjs'
import { catalogJson } from './documents.mjs'
import { markViewerAnimations } from './viewer-animations.mjs'

const nameKey = file => posix.basename(file.name, '.' + file.ext).normalize('NFC').toLowerCase()

export async function attachViewerMaterials(root, prefix, files, actorXInputs) {
  const viewer = posix.join(prefix, 'UEViewer') + '/'
  if (!files.some(file => file.ext === 'gltf' && file.path.startsWith(viewer))) return
  const dumps = Map.groupBy(files.filter(file => file.ext === 'mat' && file.path.startsWith(viewer)), nameKey)
  const clips = files.filter(file => file.ext === 'psa' && file.path.startsWith(viewer + 'Animations/'))
    .sort((a, b) => a.path.localeCompare(b.path, 'en')).slice(0, 256)
  const images = Map.groupBy(files.filter(file => file.kind === 'image' && file.preview && file.path.startsWith(prefix ? prefix + '/' : '')), nameKey)
  const slots = Object.create(null)
  for (const [name, [dump, duplicate]] of [...dumps].slice(0, 1024)) {
    if (duplicate) continue
    const content = await readBoundedText(root, dump.path, 16 * 1024)
    if (!content) continue
    const { Diffuse, Normal, Emissive } = viewerMaterialSlots(content)
    const match = value => {
      const items = images.get(value?.normalize('NFC').toLowerCase())
      return items?.length === 1 ? items[0] : null
    }
    const diffuse = match(Diffuse)
    if (!diffuse) continue
    const normal = match(Normal)
    const emissive = match(Emissive)
    const props = emissive && await readBoundedText(root, dump.path.slice(0, -4) + '.props.txt', 128 * 1024)
    const strength = props && viewerMaterialProperties(props).scalars.filter(item => item.name.toLowerCase() === 'emissiveintensity')
    const intensity = strength?.length === 1 && strength[0].value >= 0 ? strength[0].value : 1
    slots[name] = { binding: { url: diffuse.url, ...(normal && { normalUrl: normal.url }),
      ...(emissive && { emissiveUrl: emissive.url, emissiveIntensity: Math.min(intensity, 16) }) },
    textureIds: [diffuse.id, ...(normal ? [normal.id] : []), ...(emissive ? [emissive.id] : [])] }
  }
  for (const file of files) {
    if (file.ext !== 'gltf' || !file.path.startsWith(viewer)) continue
    const document = await catalogJson(root, file.path, 1024 ** 2)
    const fromViewer = isViewerGltf(document)
    if (fromViewer && file.path.startsWith(viewer + 'Meshes/')) {
      markViewerAnimations(file, document, clips)
      if (file.actorXPreview) actorXInputs.set(file.id, clips)
    }
    if (!Array.isArray(document?.materials) || document.materials.length > 128) continue
    if (fromViewer && !document.skins?.length && !document.animations?.length && document.materials.length &&
        document.materials.every(slot => /^dummy_material_\d+$/.test(slot?.name) && !slot.pbrMetallicRoughness?.baseColorTexture)) {
      file.previewPlaceholderMaterial = true
    }
    const bindings = Object.create(null)
    const related = new Set()
    for (const material of document.materials) {
      if (typeof material?.name !== 'string') continue
      const key = material.name.trim().normalize('NFC').toLowerCase()
      const slot = slots[key]
      if (!slot) continue
      bindings[key] = { ...slot.binding, ...(fromViewer && { viewerMaterial: true }) }
      for (const id of slot.textureIds) related.add(id)
    }
    if (related.size) {
      file.materialTextures = bindings
      file.relatedTextures = [...related]
    }
  }
}
