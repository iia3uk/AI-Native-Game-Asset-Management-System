import { assetTypes, concepts, searchWords } from './vocabulary.mjs'

const filler = new Set(('a an the of from for me my some any please show find want need select search with 3d ' +
  'ищу найти найди нужен нужна нужны нужно подбери подобрать покажи мне для из моей моего каталога библиотеке библиотеки с со').split(' '))
const triangleLimit = /(?<![\p{L}\p{N}])(up to|at most|max(?:imum)?|less than|under|до|не более|максимум|менее|меньше)\s+(\d{1,3}(?:[ ,]\d{3}){1,2}|\d{1,9})\s+(?:tris?|triangles?|треугольник(?:ов|а|и)?)(?![\p{L}\p{N}])/giu
const exclusive = new Set(['less than', 'under', 'менее', 'меньше'])

export function smartQuery(query) {
  let triangles = null
  const text = query.normalize('NFKC').replace(triangleLimit, (phrase, comparison, count) => {
    const maximum = Number(count.replace(/[ ,]/g, '')) - Number(exclusive.has(comparison.toLowerCase()))
    triangles = Math.min(triangles ?? Infinity, maximum)
    return ' '
  })
  const terms = concepts(searchWords(text).filter(word => !filler.has(word)))
  return { match: terms.map(term => (assetTypes.has(term) ? 'technical_terms : ' : '') + '"' + term + '"').join(' AND '), triangles, terms }
}
