const definitions = [
  ['model', '3D model', '3D-модель', 'model models mesh meshes модель модели моделей меш меши'],
  ['texture', 'Texture', 'Текстура', 'texture textures texturemap текстура текстуры текстур изображение изображения'],
  ['material', 'Material', 'Материал', 'material materials материал материалы материалов'],
  ['animation', 'Animation', 'Анимация', 'animation animations clips анимация анимации анимаций клип клипы'],
  ['audio', 'Audio', 'Аудио', 'audio sound sounds аудио звук звуки звуков'],
  ['other', 'Supporting file', 'Вспомогательный файл', ''],
  ['tree', 'Trees', 'Деревья', 'tree trees forest forests дерево деревья деревьев лес леса лесу'],
  ['pine', 'Pine', 'Сосна', 'pine pines сосна сосны сосен сосновый соснового сосновом сосновые'],
  ['oak', 'Oak', 'Дуб', 'oak oaks дуб дубы дубов'],
  ['spruce', 'Spruce', 'Ель', 'spruce spruces ель ели елей'],
  ['birch', 'Birch', 'Берёза', 'birch birches береза березы берез'],
  ['beech', 'Beech', 'Бук', 'beech beeches бук буки буков'],
  ['vegetation', 'Vegetation', 'Растительность', 'vegetation foliage plants plant grass bush bushes куст кусты трава растения растительность листва'],
  ['rock', 'Rocks', 'Камни', 'rock rocks boulder boulders stone stones камень камни камней скала скалы валун'],
  ['architecture', 'Architecture', 'Архитектура', 'architecture building buildings house houses cottage barn cabin архитектура дом дома домов здание здания зданий хижина'],
  ['character', 'Characters', 'Персонажи', 'character characters npc персонаж персонажи персонажей'],
  ['animal', 'Animals', 'Животные', 'animal animals wildlife creature creatures зверь животное животные животного'],
  ['weapon', 'Weapons', 'Оружие', 'weapon weapons sword swords axe оружие меч мечи топор'],
  ['furniture', 'Furniture', 'Мебель', 'furniture chair table bed стул стулья стол столы кровать мебель'],
  ['vehicle', 'Vehicles', 'Транспорт', 'vehicle vehicles car cars boat boats машина машины автомобиль лодка лодки транспорт'],
  ['terrain', 'Terrain', 'Рельеф', 'terrain landscape cliffs ландшафт рельеф местность'],
  ['water', 'Water', 'Вода', 'water lake river ocean pond вода озеро озера река пруд океан водоем'],
  ['fishing', 'Fishing', 'Рыбалка', 'fishing angling рыбалка рыбалки рыбалку рыболовный'],
  ['footstep', 'Footsteps', 'Шаги', 'footstep footsteps шаг шаги шагов'],
  ['mushroom', 'Mushrooms', 'Грибы', 'mushroom mushrooms гриб грибы грибов'],
  ['ambience', 'Ambience', 'Атмосфера', 'ambient ambience атмосфера атмосферы окружение'],
  ['stylized', 'Stylized', 'Стилизация', 'stylized stylised cartoon стилизованный стилизованная стилизованные стилизованных стилизованного стилизованном мультяшные стилизация'],
  ['lowpoly', 'Low-poly', 'Низкополигональные', 'lowpoly низкополигональный низкополигональная низкополигональные низкополигональных'],
  ['normalmap', 'Normal map', 'Карта нормалей', 'normalmap normalmaps'],
  ['albedo', 'Base color', 'Базовый цвет', 'albedo basecolor diffuse альбедо'],
  ['skinned', 'Skinned', 'Со скелетом', 'skinned rigged skeleton скелет скелета скелетом'],
  ['lod', 'LOD', 'LOD', 'lod уровни детализации'],
  ['collision', 'Collision name', 'Имя коллизии', 'collision collisions коллизия коллизии коллизиями'],
  ['highres', 'High resolution', 'Высокое разрешение', 'highres highresolution'],
]

export const labels = new Map(definitions.map(([id, en, ru]) => [id, { en, ru }]))
export const assetTypes = new Set(['model', 'texture', 'material', 'animation', 'audio', 'other'])
const technicalOnly = new Set(['skinned', 'lod', 'collision', 'highres'])
const topics = new Set(definitions.map(([id]) => id).filter(id => !assetTypes.has(id) && !technicalOnly.has(id)))
const parents = new Map(['oak', 'pine', 'spruce', 'birch', 'beech'].map(id => [id, 'tree']))

const aliases = new Map(definitions.flatMap(([id, , , variants]) => [id, ...variants.split(' ').filter(Boolean)].map(word => [word, id])))

export const fold = value => value.normalize('NFKC').toLowerCase().replaceAll('ё', 'е')

export function searchWords(text) {
  const splitNames = text.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .replace(/(\p{L})(\p{Nd})/gu, '$1 $2')
  const normalized = fold(splitNames).replace(/\b(low[\s_.-]+poly|normal[\s_.-]+maps?|base[\s_.-]+colou?r|high[\s_.-]+resolution|foot[\s_.-]+steps?)\b/g,
    phrase => phrase.replace(/[\s_.-]+/g, '').replace('colour', 'color'))
    .replace(/(?<![\p{L}\p{N}])карт[ауы]? нормалей(?![\p{L}\p{N}])/gu, 'normalmap')
    .replace(/(?<![\p{L}\p{N}])базов(?:ый|ого) цвет(?:а)?(?![\p{L}\p{N}])/gu, 'albedo')
  return (normalized.match(/[\p{L}\p{N}]+/gu) ?? []).filter(word => word.length <= 64)
}

export const concepts = words => [...new Set(words.map(word => aliases.get(word) ?? word))]

export function inferredTopics(words) {
  const typed = concepts(words).filter(id => topics.has(id))
  return [...new Set(typed.flatMap(id => parents.has(id) ? [id, parents.get(id)] : [id]))]
}
