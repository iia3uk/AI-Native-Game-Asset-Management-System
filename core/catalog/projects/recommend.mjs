import { assetTypes, labels } from '../intelligence/vocabulary.mjs'
import { smartQuery } from '../intelligence/query.mjs'
import { IndexInputError } from '../../index/index-errors.mjs'
import { libraryScope, pageSize, projectText } from './settings.mjs'
import { defoldPlatformLimits } from '../../engines/defold/platforms.mjs'
import { handoffProfile } from './handoff/profile.mjs'

const generic = new Set(('game games gameplay project level scene assets asset setting environment type add create ' +
  'игра игры игру игровой игровой проект уровень уровней сцена сцену ассет ассеты ассетов создание сделать нужен нужны ' +
  'мобильная мобильной mobile platform под поддержка').split(' '))
const evidenceWeight = { name: 5, path: 2, technical: 4, metadata: 3 }
const searchLimit = 300
const topics = words => words.filter(term => !assetTypes.has(term) && !generic.has(term) && !/^\d+$/.test(term))

export function projectBudget(project, ...textLimits) {
  const lines = project.brief.split(/\r\n?|\n/).filter(line => line.trim())
  const sharedBrief = lines.length === 1 ? lines[0] : ''
  const sharedLimit = smartQuery([project.style, project.genre, sharedBrief].join(' ')).triangles
  const limits = { ...(project.engine === 'defold' ? defoldPlatformLimits(project.platform) : {}), ...project.limits }
  const maximum = Math.min(limits.maxTriangles ?? Infinity, sharedLimit ?? Infinity,
    ...textLimits.map(value => value ?? Infinity))
  return Number.isFinite(maximum) ? { ...limits, maxTriangles: maximum } : limits
}

export function recommendProject(index, projectId, options) {
  return recommendAssets(index, index.projects.get(projectId), options)
}

export function recommendAssets(index, project, { q = '', type = '', limit = 24, libraryIds } = {}) {
  pageSize(limit, 0, 50)
  if (type && !assetTypes.has(type)) throw new IndexInputError('Некорректный тип ассета.', { code: 'project-invalid-type' })
  const request = smartQuery(projectText(q, 300))
  const brief = smartQuery([project.style, project.genre, project.brief].join(' '))
  const required = topics(request.terms).slice(0, 28)
  const context = topics(brief.terms).slice(0, 40)
  const types = type ? [type] : request.terms.filter(word => assetTypes.has(word))
  const limits = projectBudget(project, request.triangles)
  const records = index.projects.candidates(libraryScope(project, libraryIds), {
    terms: required.length ? required : context, types, maxTriangles: limits.maxTriangles ?? null,
    maxFileMiB: project.maxFileMiB, limit: searchLimit + 1,
  })
  const queryTerms = new Set(required)
  const contextTerms = new Set(context)
  const matches = []
  const defold = project.engine === 'defold' ? handoffProfile('defold') : null
  const formats = defold && new Set([...defold.models, ...defold.images, ...defold.audio])
  let rejected = 0
  for (const { asset, evidence } of records.slice(0, searchLimit)) {
    const reasons = new Map()
    for (const [source, words] of Object.entries(evidence)) {
      for (const term of words.split(' ')) {
        if (!queryTerms.has(term) && !contextTerms.has(term)) continue
        const weight = evidenceWeight[source] * (queryTerms.has(term) ? 3 : 1)
        if ((reasons.get(term)?.weight ?? 0) < weight) reasons.set(term, { term, source, weight, label: labels.get(term) })
      }
    }
    if ((required.length || context.length) && !reasons.size) continue
    const portable = formats?.has(asset.ext) ?? false
    matches.push({ asset, reasons: [...reasons.values()].sort((a, b) => b.weight - a.weight),
      portable, score: [...reasons.values()].reduce((sum, reason) => sum + reason.weight, 0) })
  }
  matches.sort((left, right) => right.score - left.score || Number(right.portable) - Number(left.portable))
  const assets = []
  let examined = 0
  for (const match of matches) {
    const validation = index.projectQuality(match.asset, limits)
    examined++
    if (['fail', 'unknown'].includes(validation.status)) {
      rejected++
      continue
    }
    assets.push({ ...match.asset, reasons: match.reasons.slice(0, 5).map(({ weight, ...reason }) => reason),
      checks: validation.checks, ...(defold && { defoldFormat: match.portable ? 'candidate' : 'conversion-required' }) })
    if (assets.length === limit) break
  }
  return { assets, types, limits, examined, rejected, limited: records.length > searchLimit }
}
