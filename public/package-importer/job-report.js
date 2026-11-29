import { importerLabel, tr } from './language.js'
import { formatLabel, isUnityBinary, isUnityFolder, isUnrealLoose } from './formats.js'
import { describeIssue } from './issues/index.js'
import { cookedMaterialMapLabels, cookedMeshSummary, skeletonSummary, soundWaveSummary } from './report.js'

export const assetStatus = {
  ready: ['Готово', 'Ready'], extracted: ['Прямое извлечение', 'Direct extraction'], unsupported: ['Не поддерживается', 'Unsupported'],
  available: ['Доступно для декодирования', 'Available to decode'], 'requires-engine': ['Требуется обработчик Unity', 'Requires Unity processing'], failed: ['Ошибка обработки', 'Processing failed'],
  'missing-dependencies': ['Отсутствуют зависимости', 'Missing dependencies'], converted: ['Сконвертировано', 'Converted'], skipped: ['Пропущено', 'Skipped'],
}

export function appendJobReport(details, result, element) {
  details.append(element('summary', () => tr('Отчёт об импорте', 'Import report')),
    element('p', () => Object.entries(result.report.counts).map(([key, value]) =>
      (importerLabel(assetStatus, key) ?? key) + ' · ' + value).join(' / ')),
    element('p', result.directory))
  const materials = result.report.materials
  if (materials?.written) details.append(element('p', () => tr('Описаний материалов · ', 'Material descriptions · ') + materials.written))
  const skeletons = result.report.unrealSkeletons
  if (skeletons) details.append(element('p', () => skeletonSummary(skeletons)))
  if (isUnityBinary(result.report.packageFormat)) {
    const { packageFormat, format, unityVersion, converted, total } = result.report
    details.append(element('p', () => formatLabel(packageFormat) + ' ' + format + ' · Unity ' + unityVersion +
      tr(' · Декодировано ', ' · Decoded ') + converted + tr(' из ', ' of ') + total))
  }
  if (isUnityFolder(result.report.packageFormat)) {
    const { packageFormat, engineVersion } = result.report
    details.append(element('p', () => [formatLabel(packageFormat), engineVersion].filter(Boolean).join(' · ')))
  }
  if (isUnrealLoose(result.report.packageFormat)) {
    const { packageFormat, engineVersion, unreal, media, soundCues, unrealViewer, unrealSourceMeshes,
      unrealSourceMaterials, unrealCooked, unrealEditorAnimations } = result.report
    const gltf = (unrealViewer?.gltf ?? 0) + (unrealSourceMeshes?.gltf ?? 0)
    const textured = (unrealViewer?.materials?.texturedGltf ?? 0) + (unrealSourceMeshes?.texturedGltf ?? 0)
    const materials = (unrealViewer?.materials?.materialJson ?? 0) + (unrealSourceMaterials?.materialJson ?? 0)
    const packed = (unrealViewer?.materials?.packedMaterials ?? 0) + (unrealSourceMaterials?.packedMaterials ?? 0)
    const normals = unrealSourceMaterials?.normalMaterials
    const masks = unrealSourceMaterials?.opacityMaterials
    const collision = unrealSourceMeshes?.collision
    const fbx = (unrealViewer?.derivatives?.fbx ?? 0) + (unrealSourceMeshes?.derivatives?.fbx ?? 0)
    const glb = (unrealViewer?.derivatives?.glb ?? 0) + (unrealSourceMeshes?.derivatives?.glb ?? 0)
    details.append(element('p', () => [formatLabel(packageFormat), engineVersion || unreal?.editorVersion,
      media?.png && media.png + ' PNG', media?.wav && media.wav + ' WAV',
      soundCues?.graphs && tr('Графов SoundCue · ', 'SoundCue graphs · ') + soundCues.graphs,
      soundCues?.incomplete && tr('Неполных SoundCue · ', 'Incomplete SoundCues · ') + soundCues.incomplete,
      unrealSourceMeshes?.meshes && tr('Статических моделей UE4 · ', 'UE4 static models · ') + unrealSourceMeshes.meshes,
      unrealSourceMeshes?.skeletalMeshes && tr('Скелетных моделей UE4 · ', 'UE4 skeletal models · ') + unrealSourceMeshes.skeletalMeshes,
      unrealEditorAnimations?.clips && tr('Клипов UE4 · ', 'UE4 clips · ') + unrealEditorAnimations.clips,
      unrealEditorAnimations?.models && tr('Моделей с клипами · ', 'Models with clips · ') + unrealEditorAnimations.models,
      unrealEditorAnimations?.incomplete && tr('Недоступных клипов · ', 'Unavailable clips · ') + unrealEditorAnimations.incomplete,
      collision?.shapes && tr('Форм коллизии · ', 'Collision shapes · ') + collision.shapes,
      collision?.incomplete && tr('Пакетов с неполными коллизиями · ', 'Packages with incomplete collisions · ') + collision.incomplete,
      gltf && gltf + ' glTF', unrealViewer?.psa && unrealViewer.psa + ' PSA',
      materials && tr('Описаний материалов · ', 'Material descriptions · ') + materials,
      packed && tr('С картой AO/roughness/metallic · ', 'With AO/roughness/metallic maps · ') + packed,
      normals && tr('С картой нормалей · ', 'With normal maps · ') + normals,
      masks && tr('С маской прозрачности · ', 'With opacity masks · ') + masks,
      textured && textured + tr(' glTF с текстурами', ' textured glTF'),
      fbx && fbx + ' FBX', glb && glb + ' GLB',
      unrealSourceMeshes?.issue && describeIssue(unrealSourceMeshes.issue),
      unrealEditorAnimations?.issue && describeIssue(unrealEditorAnimations.issue),
      unrealSourceMaterials?.issue && describeIssue(unrealSourceMaterials.issue),
      soundCues?.issue && describeIssue(soundCues.issue),
      unrealViewer?.issue && describeIssue(unrealViewer.issue),
      unreal?.issue && describeIssue(unreal.issue)].filter(Boolean).join(' · ')))
    if (unrealCooked) {
      const { textures, materials, meshes, audio } = unrealCooked
      details.append(element('p', () => ['Cooked UE4.27',
        textures.converted && tr('Текстуры · ', 'Textures · ') + textures.converted + ' PNG',
        materials.converted && tr('Описания материалов · ', 'Material descriptions · ') + materials.converted,
        ...cookedMaterialMapLabels(materials),
        (textures.skipped + materials.skipped) || (textures.failed + materials.failed) ?
          tr('Пропущено ', 'Skipped ') + (textures.skipped + materials.skipped) + tr(', ошибок ', ', failed ') + (textures.failed + materials.failed) : '',
        textures.issue && describeIssue(textures.issue),
        materials.issue && describeIssue(materials.issue)].filter(Boolean).join(' · ')))
      if (meshes) details.append(element('p', () => cookedMeshSummary(meshes)))
      if (audio) details.append(element('p', () => soundWaveSummary(audio, tr('Аудио из cooked-ресурсов', 'Audio from cooked assets'))))
    }
  }
  if (result.report.packageFormat === 'unreal-pak') {
    const { containerVersion, extracted, textures, materials, meshes, audio, total } = result.report
    details.append(element('p', () => 'Unreal Pak ' + containerVersion + tr(' · Извлечено ', ' · Extracted ') + extracted + tr(' из ', ' of ') + total))
    if (textures?.converted) details.append(element('p', () => tr('Текстур из cooked-ресурсов · ', 'Textures from cooked assets · ') + textures.converted + ' PNG'))
    if (materials) {
      details.append(element('p', () => [tr('Материалы из cooked-ресурсов', 'Materials from cooked assets'), materials.converted && tr('Готово ', 'Ready ') + materials.converted,
        ...cookedMaterialMapLabels(materials),
        materials.skipped && tr('Пропущено ', 'Skipped ') + materials.skipped, materials.failed && tr('Ошибок ', 'Failed ') + materials.failed,
        materials.issue && describeIssue(materials.issue)].filter(Boolean).join(' · ')))
    }
    if (meshes) details.append(element('p', () => cookedMeshSummary(meshes)))
    if (audio) details.append(element('p', () => soundWaveSummary(audio, tr('Аудио из cooked-ресурсов', 'Audio from cooked assets'))))
  }
  if (result.report.packageFormat === 'unreal-iostore') {
    const { containerVersion, extracted, extractedTypes, textures, audio, meshes, materials, total } = result.report
    details.append(element('p', () => 'Unreal IoStore ' + containerVersion + tr(' · Извлечено ', ' · Extracted ') + extracted + tr(' из ', ' of ') + total))
    if (extractedTypes) details.append(element('p', () => [
      tr('Готовых файлов · ', 'Standalone files · ') + extractedTypes.file,
      tr('Блоков в формате IoStore · ', 'IoStore chunks · ') + (extractedTypes.package + extractedTypes.bulk + extractedTypes.registry),
    ].join(' · ')))
    if (textures?.converted) details.append(element('p', () => tr('Текстур из Zen-пакетов · ', 'Textures from Zen packages · ') + textures.converted + ' PNG'))
    if (audio?.converted || audio?.skipped || audio?.failed) {
      details.append(element('p', () => soundWaveSummary(audio, tr('Аудио из Zen-пакетов', 'Audio from Zen packages'))))
    }
    if (materials) {
      details.append(element('p', () => [tr('Материалы из Zen-пакетов', 'Materials from Zen packages'), materials.converted && tr('Готово ', 'Ready ') + materials.converted,
        ...cookedMaterialMapLabels(materials),
        materials.skipped && tr('Пропущено ', 'Skipped ') + materials.skipped, materials.failed && tr('Ошибок ', 'Failed ') + materials.failed,
        materials.issue && describeIssue(materials.issue)].filter(Boolean).join(' · ')))
    }
    if (meshes) details.append(element('p', () => cookedMeshSummary(meshes, 'UE 5.3–5.4')))
  }
  if (result.report.export) {
    details.append(element('p', () => tr('Моделей сконвертировано · ', 'Models converted · ') + result.report.converted))
  }
  const unity = result.report.export?.unity
  if (unity?.status === 'completed') details.append(element('p', 'Unity Editor ' + unity.editorVersion))
  else if (unity?.issue) details.append(element('p', () => 'Unity Editor · ' + describeIssue(unity.issue)))
}
