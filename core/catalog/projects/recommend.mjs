import { assetTypes, labels } from '../intelligence/vocabulary.mjs'
import { smartQuery } from '../intelligence/query.mjs'
import { IndexInputError } from '../../index/index-errors.mjs'
import { libraryScope, pageSize, projectText } from './settings.mjs'
import { defoldPlatformLimits } from '../../engines/defold/platforms.mjs'
import { handoffProfile } from './handoff/profile.mjs'
import { verifiedVisualCandidates } from '../vision/verified-candidates.mjs'

const generic = new Set(('game games gameplay project level scene assets asset setting environment type add create ' +
  'игра игры игру игровой игровой проект уровень уровней сцена сцену ассет ассеты ассетов создание сделать нужен нужны ' +
  'мобильная мобильной mobile platform под поддержка').split(' '))
const evidenceWeight = { name: 5, path: 2, technical: 4, metadata: 3, visual: 1 }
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

function recommendationInput(project, { q = '', type = '', limit = 24, libraryIds } = {}) {
  pageSize(limit, 0, 50)
  if (type && !assetTypes.has(type)) throw new IndexInputError('Некорректный тип ассета.', { code: 'project-invalid-type' })
  const request = smartQuery(projectText(q, 300))
  const brief = smartQuery([project.style, project.genre, project.brief].join(' '))
  const required = topics(request.terms).slice(0, 28)
  const context = topics(brief.terms).slice(0, 40)
  const types = type ? [type] : request.terms.filter(word => assetTypes.has(word))
  const limits = projectBudget(project, request.triangles)
  return {
    scope: libraryScope(project, libraryIds), limit, limits, queryTerms: new Set(required), contextTerms: new Set(context),
    filters: { terms: required.length ? required : context, types, maxTriangles: limits.maxTriangles ?? null,
      maxFileMiB: project.maxFileMiB, limit: searchLimit + 1 },
  }
}

function rankedMatches(index, project, input, records, limited) {
  const { queryTerms, contextTerms, limit, limits, filters: { types } } = input
  const matches = new Map()
  const defold = project.engine === 'defold' ? handoffProfile('defold') : null
  const formats = defold && new Set([...defold.models, ...defold.images, ...defold.audio])
  let rejected = 0
  for (const { asset, evidence, visual } of records) {
    const reasons = new Map()
    for (const [source, words] of Object.entries(visual ? { ...evidence, visual: visual.terms } : evidence)) {
      for (const term of words.split(' ')) {
        if (!queryTerms.has(term) && !contextTerms.has(term)) continue
        const weight = evidenceWeight[source] * (queryTerms.has(term) ? 3 : 1)
        if ((reasons.get(term)?.weight ?? 0) < weight) reasons.set(term, { term, source, weight, label: labels.get(term) })
      }
    }
    if ((queryTerms.size || contextTerms.size) && !reasons.size) continue
    const portable = formats?.has(asset.ext) ?? false
    const ordered = [...reasons.values()].sort((a, b) => b.weight - a.weight)
    const score = ordered.reduce((sum, reason) => sum + reason.weight, 0)
    if (!matches.has(asset.id) || score > matches.get(asset.id).score) {
      matches.set(asset.id, { asset, reasons: ordered, portable, score, visual })
    }
  }
  const sorted = [...matches.values()].sort((left, right) => right.score - left.score || Number(right.portable) - Number(left.portable))
  const assets = []
  let examined = 0
  for (const match of sorted) {
    const validation = index.projectQuality(match.asset, limits)
    examined++
    if (['fail', 'unknown'].includes(validation.status)) {
      rejected++
      continue
    }
    const reasons = match.reasons.slice(0, 5).map(({ weight, ...reason }) => reason)
    const visualEvidence = match.visual && match.reasons.some(reason => reason.source === 'visual')
    assets.push({ ...match.asset, reasons, ...(visualEvidence && { visualEvidence: {
      language: match.visual.language, model: match.visual.model, analyzedAt: match.visual.analyzedAt,
    } }),
      checks: validation.checks, ...(defold && { defoldFormat: match.portable ? 'candidate' : 'conversion-required' }) })
    if (assets.length === limit) break
  }
  return { assets, types, limits, examined, rejected, limited }
}

export function recommendAssets(index, project, options) {
  const input = recommendationInput(project, options)
  const records = index.projects.candidates(input.scope, input.filters)
  return rankedMatches(index, project, input, records.slice(0, searchLimit), records.length > searchLimit)
}

export async function recommendAssetsWithVisualReports(index, project, options, signal) {
  const input = recommendationInput(project, options)
  const records = index.projects.candidates(input.scope, input.filters)
  const candidates = index.projects.candidates(input.scope, { ...input.filters, visual: true })
  const visual = await verifiedVisualCandidates(index, candidates.slice(0, searchLimit), input.scope, signal)
  return rankedMatches(index, project, input, [...records.slice(0, searchLimit), ...visual],
    records.length > searchLimit || candidates.length > searchLimit)
}
