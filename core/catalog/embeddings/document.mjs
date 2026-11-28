import { createHash } from 'node:crypto'

export function embeddingDocument(name, profile) {
  const text = [
    name.replaceAll(/[\x00-\x1f\x7f]/g, ' ').slice(0, 300),
    profile.description.en,
    profile.description.ru,
    ...profile.tags.map(tag => tag.en + ' / ' + tag.ru),
  ].join('\n')
  return { text, key: createHash('sha256').update(text).digest('hex') }
}
