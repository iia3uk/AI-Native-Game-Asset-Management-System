import { tr, viewerLocale, viewerOption, viewerError } from '../viewer/language.js'
import { normalize } from './format.js'
import { fileReviewKey, storageNamespace, storedValue } from './viewer-storage.js'

const categories = {
  Animals: ['Животные', 'Animals'], Animations: ['Анимации', 'Animations'], Architecture: ['Архитектура', 'Architecture'], Bushes: ['Кустарники', 'Bushes'], Characters: ['Персонажи', 'Characters'],
  Crafting: ['Ремесло', 'Crafting'], Dungeons: ['Подземелья', 'Dungeons'], Fishing: ['Рыбалка', 'Fishing'], Magic: ['Магия', 'Magic'], Mixed_Packs: ['Смешанные наборы', 'Mixed packs'],
  Mounts: ['Ездовые животные', 'Mounts'], Nature: ['Природа', 'Nature'], Resources: ['Ресурсы', 'Resources'], Rocks: ['Камни', 'Rocks'], Terrain: ['Рельеф', 'Terrain'], Textures: ['Текстуры', 'Textures'],
  Trees: ['Деревья', 'Trees'], Vegetation: ['Растительность', 'Vegetation'], VFX: ['Эффекты', 'Effects'], Villages: ['Поселения', 'Villages'],
  Local: ['Папка', 'Folder'],
}
const classificationStorage = storageNamespace + '.classification.v1'
export const newCategory = '__new_category__'
const noCategory = '__no_category__'

export function createClassification(storage) {
  function loadClassification() {
    try {
      const data = JSON.parse(storedValue(storage, classificationStorage) ?? '{}')
      return { names: data.names ?? {}, roots: data.roots ?? {}, models: data.models ?? {} }
    } catch { return { names: {}, roots: {}, models: {} } }
  }

  const classification = loadClassification()
  let revision = 0

  const folderCategory = pack => pack.folderKey ? classification.roots[pack.folderKey] ?? noCategory : pack.category ?? noCategory
  const modelCategory = (pack, file) => classification.models[fileReviewKey(pack, file.id)] ?? folderCategory(pack)
  function modelsInCategory(pack, selected) {
    if (!selected) return pack.models
    if (pack.modelIds) {
      return pack.modelIds.reduce((sum, id) => sum + Number((classification.models[fileReviewKey(pack, id)] ?? folderCategory(pack)) === selected), 0)
    }
    let count = folderCategory(pack) === selected ? pack.models : 0
    for (const [key, category] of Object.entries(classification.models)) if (key.startsWith(pack.id + ':')) {
      count += Number(category === selected) - Number(folderCategory(pack) === selected)
    }
    return count
  }

  function knownCategories() {
    return [...new Set([...Object.keys(categories), ...Object.keys(classification.names)])].filter(id => id !== 'Local')
      .sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b), viewerLocale()))
  }

  function fillCategories(select, empty, editable) {
    const value = select.value
    select.replaceChildren(viewerOption(empty, ''), ...knownCategories().map(id => viewerOption(() => categoryLabel(id), id)),
      viewerOption(() => tr('Без категории', 'Uncategorized'), noCategory))
    if (editable) select.append(viewerOption(() => tr('Новая категория…', 'New category…'), newCategory))
    if (Array.from(select.options).some(item => item.value === value)) select.value = value
  }

  function categoryValue(select, input) {
    if (select.value !== newCategory) return select.value
    const title = input.value.trim().replace(/\s+/g, ' ')
    if (!title) throw viewerError(() => tr('Введите название категории.', 'Enter a category name.'))
    const normalized = normalize(title)
    const existing = knownCategories().find(id => categoryNames(id).some(name => normalize(name) === normalized))
    if (existing) return existing
    const id = 'custom-' + crypto.randomUUID()
    classification.names[id] = title
    return id
  }

  function persistCategories() {
    storage.setItem(classificationStorage, JSON.stringify(classification))
    revision++
  }

  const categoryNames = key => key === noCategory ? ['Без категории', 'Uncategorized'] :
    Object.hasOwn(classification.names, key) ? [classification.names[key]] :
      Object.hasOwn(categories, key) ? categories[key] : [key ?? '']
  const categoryLabel = key => {
    const labels = categoryNames(key)
    return labels.length === 1 ? labels[0] : tr(...labels)
  }

  return {
    get revision() { return revision },
    folderCategory, modelCategory, categoryLabel, categoryNames, modelsInCategory, fillCategories, categoryValue, persistCategories,
    modelOverride: key => classification.models[key],
    setFolderCategory: (key, value) => { classification.roots[key] = value },
    setModelCategory: (key, value) => {
      if (value) classification.models[key] = value
      else delete classification.models[key]
    },
  }
}
