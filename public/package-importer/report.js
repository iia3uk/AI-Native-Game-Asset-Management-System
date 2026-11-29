import { describeIssue } from './issues/index.js'
import { tr, importerLabel, showImporterText } from './language.js'
import { unityMaterialDetails, unityMaterialMaps } from './unity-materials.js'
import { recoveryLabel } from './recovery.js'

const artifactStatus = {
  ready: ['Оригинал', 'Original'], converted: ['Сконвертирован', 'Converted'], extracted: ['Извлечён', 'Extracted'],
  'requires-tool': ['Требуется Blender', 'Requires Blender'], 'missing-dependencies': ['Отсутствуют зависимости', 'Missing dependencies'],
  unsupported: ['Не поддерживается', 'Unsupported'], failed: ['Ошибка', 'Failed'],
}

const artifactRoles = {
  prefab: ['Префаб', 'Prefab'], component: ['Компонент', 'Component'], mesh: ['Меш', 'Mesh'],
  animation: ['Анимация', 'Animation'], texture: ['Текстура', 'Texture'], material: ['Материал', 'Material'], audio: ['Аудио', 'Audio'],
  model: ['Модель', 'Model'], 'skeletal-model': ['Модель со скелетом', 'Skinned model'], skeleton: ['Скелет', 'Skeleton'], 'material-source': ['Свойства материала', 'Material properties'],
  'preview-texture': ['Карта каналов для предпросмотра', 'Packed map for preview'],
  'actorx-settings': ['Настройки PSA', 'PSA settings'], 'animation-buffer': ['Ключи анимации', 'Animation keys'],
  'collision-shapes': ['Данные коллизии', 'Collision data'], 'collision-preview': ['Предпросмотр коллизии', 'Collision preview'],
  'sound-cue': ['Граф SoundCue', 'SoundCue graph'],
  'skeleton-reference': ['Исходная поза меша', 'Mesh reference pose'],
}

export function soundWaveSummary(audio, label) {
  return [label, audio.converted && tr('Готово ', 'Ready ') + audio.converted,
    audio.skipped && tr('Пропущено ', 'Skipped ') + audio.skipped, audio.failed && tr('Ошибок ', 'Failed ') + audio.failed,
    audio.issue && describeIssue(audio.issue)].filter(Boolean).join(' · ')
}

export function cookedMeshSummary(meshes, version = 'UE4.27') {
  return [tr('Модели cooked ', 'Cooked models ') + version,
    meshes.meshes && tr('Моделей · ', 'Models · ') + meshes.meshes,
    meshes.skeletalMeshes && tr('Скелетных · ', 'Skinned models · ') + meshes.skeletalMeshes,
    meshes.gltf && 'LOD · ' + meshes.gltf,
    meshes.texturedGltf && tr('С текстурами · ', 'Textured · ') + meshes.texturedGltf,
    meshes.missingLods && tr('Недоступных LOD · ', 'Unavailable LODs · ') + meshes.missingLods,
    meshes.derivatives?.fbx && meshes.derivatives.fbx + ' FBX',
    meshes.derivatives?.glb && meshes.derivatives.glb + ' GLB',
    meshes.collision?.shapes && tr('Форм коллизии · ', 'Collision shapes · ') + meshes.collision.shapes,
    meshes.collision?.incomplete && tr('Неполных коллизий · ', 'Incomplete collisions · ') + meshes.collision.incomplete,
    meshes.collision?.issue && describeIssue(meshes.collision.issue),
    meshes.skipped && tr('Пропущено · ', 'Skipped · ') + meshes.skipped,
    meshes.failed && tr('Ошибок · ', 'Failed · ') + meshes.failed,
    meshes.issue && describeIssue(meshes.issue)].filter(Boolean).join(' · ')
}

export function cookedMaterialMapLabels(materials) {
  return [materials.normalMaterials && tr('С картой нормалей · ', 'With normal maps · ') + materials.normalMaterials,
    materials.packedMaterials && tr('С картой AO/roughness/metallic · ', 'With AO/roughness/metallic maps · ') + materials.packedMaterials]
}

export function skeletonSummary(rigs) {
  return [tr('Скелеты UE4', 'UE4 skeletons'), rigs.skeletons && tr('Скелетов · ', 'Skeletons · ') + rigs.skeletons,
    rigs.meshReferencePoses && tr('Поз мешей · ', 'Mesh reference poses · ') + rigs.meshReferencePoses,
    rigs.linked && tr('Подтверждённых связей · ', 'Verified links · ') + rigs.linked,
    rigs.incomplete && tr('Недоступных · ', 'Unavailable · ') + rigs.incomplete,
    rigs.issue && describeIssue(rigs.issue)].filter(Boolean).join(' · ')
}

export function assetLabel(asset) {
  const atlas = asset.sprite?.packed && tr(`, атлас #${asset.sprite.packed.atlasPathId}`, `, atlas #${asset.sprite.packed.atlasPathId}`)
  const sprite = asset.sprite && tr(`Спрайт ${asset.width} × ${asset.height} (текстура #${asset.sprite.texturePathId}${atlas || ''})`, `Sprite ${asset.width} × ${asset.height} (texture #${asset.sprite.texturePathId}${atlas || ''})`)
  const audio = asset.audio && tr(`PCM 16 бит, ${asset.audio.sampleRate} Гц, ${asset.audio.channels} кан.`, `16-bit PCM, ${asset.audio.sampleRate} Hz, ${asset.audio.channels} ch.`)
  const material = asset.material && (asset.material.shaderName ? tr('Материал ', 'Material ') + asset.material.shaderName :
    asset.material.profile === 'standard' ? tr('Материал Standard', 'Standard material') : tr('Привязки материала', 'Material bindings'))
  const skin = asset.skin && tr(`Костей ${asset.skin.joints}, влияний до ${asset.skin.maxInfluences}`, `Bones: ${asset.skin.joints}, up to ${asset.skin.maxInfluences} influences`)
  const clips = asset.clips?.length && tr('Клипов ', 'Clips: ') + asset.clips.length
  const animation = asset.animation && tr(`Кривых ${asset.animation.tracks}, ключей ${asset.animation.keys}`, `Curves: ${asset.animation.tracks}, keys: ${asset.animation.keys}`)
  const texture = !sprite && asset.textureEncoding && asset.width > 0 && asset.height > 0 && `${asset.width} × ${asset.height}`
  return asset.sourcePath ?? asset.path ?? [asset.name, sprite, audio, material, skin, clips, animation, asset.textureEncoding?.toUpperCase(),
    texture, asset.textureStorage === 'companion' && tr('Внешние данные', 'External data'),
    [asset.member, asset.pathId].filter(Boolean).join(' #')].filter(Boolean).join(' · ')
}

const unityPreviewMaterials = {
  bound: ['Материалы восстановлены в GLB', 'Materials restored in GLB'],
  partial: ['Материалы восстановлены в GLB частично', 'Materials partially restored in GLB'],
  ambiguous: ['Разные префабы назначают этому мешу разные материалы', 'Different prefabs assign different materials to this mesh'],
  unresolved: ['Ссылки Unity на материалы не удалось прочитать', 'Unity material references could not be read'],
  unavailable: ['Для этих материалов нет поддерживаемого предпросмотра', 'A preview is unavailable for these materials'],
  'slot-count': ['Число материалов не совпадает с числом частей меша', 'The material count differs from the mesh part count'],
}

export function appendManifest({ details, record, json, element, button, assetStatus, selectAsset }) {
  const list = element('ul')
  const more = button(() => tr('Показать файлы', 'Show files'), () => void load())
  let offset = 0
  let loading = false
  async function load() {
    if (loading) return
    loading = more.disabled = true
    try {
      const page = await json('/api/index/jobs/' + record.id + '/manifest?offset=' + offset)
      for (const [index, asset] of page.assets.entries()) {
        const name = () => assetLabel(asset)
        const ordinal = offset + index
        const row = element('li', () => name() + ' · ' + (importerLabel(assetStatus, asset.status) ?? asset.status))
        const recovery = page.recovery?.[index]
        if (recoveryLabel(recovery)) row.append(element('p', () => recoveryLabel(recovery)))
        if (asset.sourceRetired) row.append(element('p', () => tr('Служебная копия исходника удалена.', 'The managed source copy was removed.')))
        const issues = [...new Set([asset.issue, ...(asset.issues ?? [])])].filter(issue => /^(unity|unreal)-/.test(issue))
        if (issues.length) row.append(element('p', () => issues.map(describeIssue).join(' · ')))
        if (Array.isArray(asset.missingLods) && asset.missingLods.length) {
          row.append(element('p', () => tr('Недоступные LOD · ', 'Unavailable LODs · ') + asset.missingLods.join(', ')))
        }
        if (asset.materialDescription) {
          const { path, shader } = asset.materialDescription
          row.append(element('p', () => [tr('Привязки материала', 'Material bindings'), shader, path].filter(Boolean).join(' · ')))
        }
        if (Object.hasOwn(unityPreviewMaterials, asset.materialPreview)) {
          row.append(element('p', () => importerLabel(unityPreviewMaterials, asset.materialPreview)))
        }
        if (asset.unboundClips) row.append(element('p', () => tr('Клипов без привязки к этому мешу · ', 'Clips unbound to this mesh · ') + asset.unboundClips))
        for (const detail of unityMaterialDetails(asset)) row.append(element('p', detail))
        if (asset.soundCue) row.append(element('p', () => tr('Связанных WAV · ', 'Linked WAV files · ') + asset.soundCue.linkedWaves))
        const artifacts = [asset.artifact, ...(asset.exports ?? [])].filter(item => item && item.format !== 'meta')
        if (artifacts.length) {
          const results = element('ul')
          for (const item of artifacts) {
            const role = () => item.method === 'unreal-normal-map' ? tr('Карта нормалей OpenGL', 'OpenGL normal map') :
              item.method === 'unreal-opacity-mask' ? tr('Текстура с маской прозрачности', 'Opacity mask texture') : importerLabel(artifactRoles, item.role)
            const label = () => [role(), item.name].filter(Boolean).join(' ')
            results.append(element('li', () => [
              item.format.toUpperCase(), role() && label(), importerLabel(artifactStatus, item.status) ?? item.status, item.path,
              item.width && item.height && `${item.width} × ${item.height}`,
              item.materialBindings?.slots && tr('Привязок материалов Unity ', 'Unity material bindings ') + item.materialBindings.slots,
              item.materialBindings && unityMaterialMaps(item.materialBindings.channels),
              item.bones && tr(`Костей ${item.bones}`, `Bones: ${item.bones}`),
              item.method === 'unreal-editor-animation' && tr(`Кадров ${item.frames}`, `Frames: ${item.frames}`),
              Number.isInteger(item.mip) && tr(`Мип ${item.mip}`, `Mip ${item.mip}`),
              item.audio?.bits && tr(`PCM ${item.audio.bits} бит, ${item.audio.sampleRate} Гц, ${item.audio.channels} кан.`, `${item.audio.bits}-bit PCM, ${item.audio.sampleRate} Hz, ${item.audio.channels} ch.`),
              ...[item.issue, ...(item.issues ?? [])].filter(Boolean).map(describeIssue),
            ].filter(Boolean).join(' · ')))
          }
          row.append(results)
        }
        if (selectAsset && (asset.output || asset.metadata || asset.preview || asset.materialDescription ||
            asset.artifact?.path || asset.exports?.some(item => item.path))) {
          const actions = element('div')
          actions.className = 'index-toolbar'
          actions.append(button(() => tr('Выбрать для экспорта', 'Select for export'), () => selectAsset(ordinal, name)))
          row.append(actions)
        }
        list.append(row)
      }
      if (page.nextOffset === null) more.remove()
      else {
        offset = page.nextOffset
        showImporterText(more, () => tr('Показать ещё', 'Show more'))
      }
    } catch (error) {
      showImporterText(more, () => tr('Повторить загрузку файлов', 'Retry loading files'))
      more.title = error.message
    } finally {
      loading = more.disabled = false
    }
  }
  details.append(list, more)
}
