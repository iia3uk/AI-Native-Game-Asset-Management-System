const channels = {
  baseColor: 'базовый цвет',
  specular: 'цвет отражений',
  roughness: 'шероховатость',
  metallicRoughness: 'металличность и шероховатость',
  occlusion: 'затенение',
  normal: 'нормали',
  emissive: 'свечение',
  detailColor: 'детализация цвета',
  detailNormal: 'детализация нормалей',
  detailRoughness: 'детализация шероховатости',
}

const issues = {
  'material-reference-missing': 'Материал отсутствует в импорте',
  'unsupported-shader-or-alpha': 'Шейдер или режим прозрачности не поддерживается',
  'unsupported-alpha': 'Режим смешивания не восстановлен',
  'unsupported-cull': 'Отсечение лицевых сторон не поддерживается в GLB',
  'transparent-specular-approximation': 'Прозрачность перенесена с упрощённой обработкой отражений',
  'specular-color-unavailable': 'Исходный цвет отражений недоступен',
  'simple-lit-lighting-approximation': 'Освещение Simple Lit приближено к PBR в GLB',
  'hdrp-specular-approximation': 'Отражения HDRP перенесены с приближённым учётом энергии',
  'hdrp-backface-normal-approximation': 'Нормали обратной стороны HDRP переданы приближённо',
  'unsupported-uv-mapping': 'Способ проекции текстуры не поддерживается в GLB',
  'unlit-emission-unavailable': 'Отдельная эмиссия HDRP Unlit сохранена в исходных данных',
  'detail-keywords-unsupported': 'Вариант детализации URP не подтверждён',
  'detail-sampling-unsupported': 'Карты детализации используют несовместимые UV или параметры выборки',
  'detail-filtering-approximation': 'Линейная фильтрация детализации приближена при запекании',
  'detail-color-clamped': 'Яркость запечённой детализации ограничена диапазоном GLB',
  'detail-normal-basis-unsupported': 'Нормали детализации используют неподдерживаемую основу UV',
  'detail-color-space-assumed-linear': 'Цвет детализации Standard запечён в предположении линейного режима Unity',
  'detail-normal-keyword-inactive': 'Карта нормалей детализации сохранена, ключевое слово Unity для нормалей отключено',
  'inactive-smoothness-source': 'Источник гладкости из настроек не активирован в шейдере',
  'material-keywords': 'Вариант шейдера не подтверждён',
  'unsupported-material-feature': 'Часть свойств шейдера не восстановлена',
  'smoothness-source-unsupported': 'Исходный альфа-канал гладкости недоступен',
  'smoothness-sampling-mismatch': 'Карты гладкости и металличности используют разные параметры выборки',
  'normal-tangent-missing': 'Для карты нормалей нужны тангенты меша',
  'texture-reference-missing': 'Текстура отсутствует в импорте',
  'mesh-uv-missing': 'У меша нет UV-координат для привязки текстуры',
  'texture-format-unsupported': 'Формат или цветовое пространство карты не поддерживается',
  'texture-image-unavailable': 'Данные изображения недоступны',
  'texture-budget': 'Достигнут лимит текстур GLB',
  'texture-wrap-unsupported': 'Режим повторения текстуры не поддерживается в GLB',
  'texture-anisotropy': 'Анизотропная фильтрация текстуры не перенесена',
}

export function unityMaterialDetails(asset) {
  const maps = (asset.materialChannels ?? []).map(channel => channels[channel]).filter(Boolean)
  const notes = (asset.materialIssues ?? []).map(issue => issues[issue]).filter(Boolean)
  return [maps.length && 'Карты GLB · ' + maps.join(', '), notes.join(' · ')].filter(Boolean)
}
