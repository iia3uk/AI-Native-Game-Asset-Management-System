import { audioFormats } from '../../files/formats.mjs'
import { concepts, inferredTopics, labels, searchWords } from './vocabulary.mjs'

const materialFormats = new Set(['mat', 'mtl'])
const animationFormats = new Set(['anim', 'bvh', 'psa'])
const validMetric = value => Number.isSafeInteger(value) && value >= 0
const words = values => [...new Set(values)].join(' ')

function typeOf(asset) {
  if (animationFormats.has(asset.ext)) return 'animation'
  if (materialFormats.has(asset.ext)) return 'material'
  if (audioFormats.has(asset.ext)) return 'audio'
  if (asset.kind === 'model') return 'model'
  if (asset.kind === 'image') return 'texture'
  return 'other'
}

export function classifyAsset(asset, analysis) {
  const type = typeOf(asset)
  const name = asset.name.slice(0, -(asset.ext.length + 1))
  const path = asset.path.slice(0, -(asset.name.length))
  const nameWords = searchWords(name)
  const folderWords = searchWords(path)
  const tagSources = new Map()
  for (const id of inferredTopics(nameWords)) tagSources.set(id, 'name')
  for (const id of inferredTopics(folderWords)) if (!tagSources.has(id)) tagSources.set(id, 'path')
  if (type === 'texture' && nameWords.includes('normal')) tagSources.set('normalmap', 'name')
  const metrics = ['analyzed', 'partial'].includes(analysis?.status) ? analysis.metrics ?? {} : {}
  const triangles = type === 'model' && validMetric(metrics.triangles) ? metrics.triangles : null
  const width = type === 'texture' && validMetric(metrics.width) && metrics.width > 0 ? metrics.width : null
  const height = type === 'texture' && validMetric(metrics.height) && metrics.height > 0 ? metrics.height : null
  const features = [
    triangles > 0 && triangles <= 5_000 && 'lowpoly',
    metrics.skins > 0 && 'skinned',
    metrics.animations > 0 && 'animation',
    metrics.lod === true && 'lod',
    metrics.collisionNamed === true && 'collision',
    width >= 2048 && height >= 2048 && 'highres',
  ]
  for (const feature of features.filter(Boolean)) tagSources.set(feature, 'analysis')
  const tags = [...tagSources].map(([id, source]) => ({ id, ...labels.get(id), source }))
  const description = {}
  for (const lang of ['en', 'ru']) {
    const count = triangles === null ? '' : triangles + (lang === 'en' ? ' tri.' : ' треуг.')
    const size = width && height ? width + ' × ' + height + ' px' : ''
    const facts = tags.filter(tag => tag.source === 'analysis').map(tag => tag[lang])
    description[lang] = [labels.get(type)[lang] + ' (' + asset.ext.toUpperCase() + ')', count, size, ...facts].filter(Boolean).join(' · ')
  }
  const metadata = searchWords([asset.category, ...JSON.parse(asset.tags), asset.note, asset.license].join(' '))
  const resolution = width && height ? Math.max(width, height) : null
  const sizeTerm = [2048, 4096, 8192].includes(resolution) ? resolution / 1024 + 'k' : ''
  return {
    type, triangles, profile: { type, label: labels.get(type), description, tags },
    nameTerms: words([...nameWords, asset.ext, ...concepts(nameWords)]),
    pathTerms: words([...folderWords, ...concepts(folderWords)]),
    technicalTerms: words([type, ...tagSources.keys(), sizeTerm].filter(Boolean)),
    metadataTerms: words([...metadata, ...concepts(metadata)]),
  }
}
