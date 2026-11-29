import { IndexInputError } from './index-errors.mjs'

const fields = ['category', 'tags', 'note', 'review', 'license']
const reviews = new Set(['', 'candidate', 'later', 'excluded'])
const batchFields = ['category', 'review', 'addTags', 'removeTags']
const maxAssetBatch = 100

export function stringField(value, max) {
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) {
    throw new IndexInputError('Некорректное текстовое поле.', { code: 'index-metadata-text' })
  }
  return value.trim()
}

function tagsField(value) {
  if (!Array.isArray(value) || value.length > 32) throw new IndexInputError('У файла может быть не больше 32 тегов.', { code: 'index-metadata-tags' })
  return [...new Set(value.map(tag => stringField(tag, 60)).filter(Boolean))]
}

function validateChange(change, allowed) {
  if (!change || typeof change !== 'object' || Array.isArray(change)) throw new IndexInputError('Некорректные метаданные.')
  if (Object.keys(change).some(key => !allowed.includes(key))) throw new IndexInputError('Неизвестное поле метаданных.')
}

export function validateMetadataChange(change) {
  validateChange(change, fields)
}

export function metadataFields({ category, tags, note, review, license }) {
  if (!reviews.has(review)) throw new IndexInputError('Некорректная отметка отбора.', { code: 'index-metadata-review' })
  return { category: stringField(category, 80), tags: JSON.stringify(tagsField(tags)), note: stringField(note, 1200),
    review, license: stringField(license, 300) }
}

export function batchMetadata(input) {
  if (!Array.isArray(input?.assetIds) || input.assetIds.length < 1 || input.assetIds.length > maxAssetBatch) {
    throw new IndexInputError('Выберите от 1 до ' + maxAssetBatch + ' файлов.')
  }
  const { change } = input
  validateChange(change, batchFields)
  const updates = {}
  if (Object.hasOwn(change, 'category')) updates.category = stringField(change.category, 80)
  if (Object.hasOwn(change, 'review')) {
    if (!reviews.has(change.review)) throw new IndexInputError('Некорректная отметка отбора.', { code: 'index-metadata-review' })
    updates.review = change.review
  }
  const add = Object.hasOwn(change, 'addTags') ? tagsField(change.addTags) : []
  const remove = Object.hasOwn(change, 'removeTags') ? new Set(tagsField(change.removeTags)) : new Set()
  if (add.some(tag => remove.has(tag)) || (!add.length && !remove.size && !Object.keys(updates).length)) {
    throw new IndexInputError('Укажите изменения. Один тег нельзя одновременно добавить и удалить.', { code: 'index-metadata-batch-input' })
  }
  return {
    ids: [...new Set(input.assetIds)],
    apply(asset) {
      const tags = [...new Set([...asset.tags.filter(tag => !remove.has(tag)), ...add])]
      if (tags.length > 32) throw new IndexInputError('Превышен лимит тегов для файла «' + asset.name + '».',
        { code: 'index-metadata-tag-limit', details: { name: asset.name } })
      return { ...updates, tags }
    },
  }
}
