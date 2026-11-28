export function assetMetadataFilter({ category = '', tag = '', review = 'any' } = {}) {
  const predicates = []
  const args = []
  if (category) {
    predicates.push('a.category = ?')
    args.push(category)
  }
  if (tag) {
    predicates.push('EXISTS (SELECT 1 FROM json_each(a.tags) AS tag WHERE tag.value = ?)')
    args.push(tag)
  }
  if (review !== 'any') {
    predicates.push('a.review = ?')
    args.push(review === 'unreviewed' ? '' : review)
  }
  return { clause: predicates.length ? ' AND ' + predicates.join(' AND ') : '', args }
}
