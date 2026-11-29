import { tr, importerLabel } from './language.js'
const channels = {
  baseColor: ['базовый цвет', 'base color'],
  specular: ['цвет отражений', 'specular color'],
  roughness: ['шероховатость', 'roughness'],
  metallicRoughness: ['металличность и шероховатость', 'metallic and roughness'],
  occlusion: ['затенение', 'occlusion'],
  normal: ['нормали', 'normals'],
  emissive: ['свечение', 'emission'],
  detailColor: ['детализация цвета', 'detail color'],
  detailNormal: ['детализация нормалей', 'detail normals'],
  detailRoughness: ['детализация шероховатости', 'detail roughness'],
}

const issues = {
  'material-reference-missing': ['Материал отсутствует в импорте', 'Material missing from the import'],
  'unsupported-shader-or-alpha': ['Шейдер или режим прозрачности не поддерживается', 'Unsupported shader or alpha mode'],
  'unsupported-alpha': ['Режим смешивания не восстановлен', 'Blend mode was not recovered'],
  'unsupported-cull': ['Отсечение лицевых сторон не поддерживается в GLB', 'GLB does not support front-face culling'],
  'transparent-specular-approximation': ['Прозрачность перенесена с упрощённой обработкой отражений', 'Transparency uses simplified specular shading'],
  'specular-color-unavailable': ['Исходный цвет отражений недоступен', 'Source specular color unavailable'],
  'simple-lit-lighting-approximation': ['Освещение Simple Lit приближено к PBR в GLB', 'Simple Lit lighting is approximated with PBR in GLB'],
  'hdrp-specular-approximation': ['Отражения HDRP перенесены с приближённым учётом энергии', 'HDRP specular uses approximate energy handling'],
  'hdrp-backface-normal-approximation': ['Нормали обратной стороны HDRP переданы приближённо', 'HDRP back-face normals are approximate'],
  'unsupported-uv-mapping': ['Способ проекции текстуры не поддерживается в GLB', 'GLB does not support this texture projection'],
  'unlit-emission-unavailable': ['Отдельная эмиссия HDRP Unlit сохранена в исходных данных', 'Separate HDRP Unlit emission remains in the source data'],
  'detail-keywords-unsupported': ['Вариант детализации URP не подтверждён', 'URP detail variant unverified'],
  'detail-sampling-unsupported': ['Карты детализации используют несовместимые UV или параметры выборки', 'Detail maps use incompatible UVs or sampling'],
  'detail-filtering-approximation': ['Линейная фильтрация детализации приближена при запекании', 'Detail baking approximates linear filtering'],
  'detail-color-clamped': ['Яркость запечённой детализации ограничена диапазоном GLB', 'Baked detail brightness is clamped to the GLB range'],
  'detail-normal-basis-unsupported': ['Нормали детализации используют неподдерживаемую основу UV', 'Detail normals require an unsupported UV basis'],
  'detail-color-space-assumed-linear': ['Цвет детализации Standard запечён в предположении линейного режима Unity', 'Standard detail color was baked assuming linear Unity rendering'],
  'detail-normal-keyword-inactive': ['Карта нормалей детализации сохранена, ключевое слово Unity для нормалей отключено', 'The detail normal map was kept. Unity\'s normal keyword is disabled.'],
  'inactive-smoothness-source': ['Источник гладкости из настроек не активирован в шейдере', 'The shader does not use the configured smoothness source'],
  'material-keywords': ['Вариант шейдера не подтверждён', 'Shader variant unverified'],
  'unsupported-material-feature': ['Часть свойств шейдера не восстановлена', 'Some shader properties were not recovered'],
  'smoothness-source-unsupported': ['Исходный альфа-канал гладкости недоступен', 'Source alpha for smoothness unavailable'],
  'smoothness-sampling-mismatch': ['Карты гладкости и металличности используют разные параметры выборки', 'Smoothness and metallic maps use different sampling'],
  'normal-tangent-missing': ['Для карты нормалей нужны тангенты меша', 'The normal map requires mesh tangents'],
  'texture-reference-missing': ['Текстура отсутствует в импорте', 'Texture missing from the import'],
  'mesh-uv-missing': ['У меша нет UV-координат для привязки текстуры', 'The mesh has no UVs for this texture'],
  'texture-format-unsupported': ['Формат или цветовое пространство карты не поддерживается', 'Unsupported map format or color space'],
  'texture-image-unavailable': ['Данные изображения недоступны', 'Image data unavailable'],
  'texture-budget': ['Достигнут лимит текстур GLB', 'GLB texture budget reached'],
  'texture-wrap-unsupported': ['Режим повторения текстуры не поддерживается в GLB', 'GLB does not support this texture wrap mode'],
  'texture-anisotropy': ['Анизотропная фильтрация текстуры не перенесена', 'Texture anisotropy was not transferred'],
}

export const unityMaterialIssue = issue => importerLabel(issues, issue)

export function unityMaterialMaps(values) {
  const maps = Array.isArray(values) ? values.filter(channel => Object.hasOwn(channels, channel)) : []
  return maps.length ? tr('Карты GLB · ', 'GLB maps · ') + maps.map(channel => importerLabel(channels, channel)).join(', ') : ''
}

export function unityMaterialDetails(asset) {
  const notes = (asset.materialIssues ?? []).filter(issue => Object.hasOwn(issues, issue))
  return [
    unityMaterialMaps(asset.materialChannels) && (() => unityMaterialMaps(asset.materialChannels)),
    notes.length && (() => notes.map(unityMaterialIssue).join(' · ')),
  ].filter(Boolean)
}
