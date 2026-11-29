import { assetTypes, labels } from '../intelligence/vocabulary.mjs'
import { smartQuery } from '../intelligence/query.mjs'
import { IndexInputError } from '../../index/index-errors.mjs'
import { libraryScope, pageSize, projectText } from './settings.mjs'
import { defoldPlatformLimits } from '../../engines/defold/platforms.mjs'
import { handoffProfile } from './handoff/profile.mjs'
import { verifyVisualCandidate } from '../vision/verified-candidates.mjs'

const generic = new Set(('game games gameplay project level scene assets asset setting environment type add create ' +
  'игра игры игру игровой игровой проект уровень уровней сцена сцену ассет ассеты ассетов создание сделать нужен нужны ' +
  'мобильная мобильной mobile platform под поддержка').split(' '))
const evidenceWeight = { name: 5, path: 2, technical: 4, metadata: 3, visual: 1 }
const searchLimit = 300
const { models, images, audio } = handoffProfile('defold')
const defoldFormats = new Set([...models, ...images, ...audio])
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
  const terms = required.length ? required : context
  const formats = project.engine === 'defold' ? defoldFormats : null
  return {
    scope: libraryScope(project, libraryIds), limit, limits, formats, queryTerms: new Set(required), contextTerms: new Set(context),
    filters: { terms, types, maxTriangles: limits.maxTriangles ?? null, preferredFormats: !terms.length && formats ? [...formats] : [],
      maxFileMiB: project.maxFileMiB, limit: searchLimit + 1 },
  }
}

function rankedCandidates(input, records) {
  const { queryTerms, contextTerms, formats } = input
  const order = new Map()
  const catalogScores = new Map()
  const matches = []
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
    if (visual && score <= (catalogScores.get(asset.id) ?? -1)) continue
    if (!visual) catalogScores.set(asset.id, score)
    if (!order.has(asset.id)) order.set(asset.id, order.size)
    matches.push({ asset, reasons: ordered, portable, score, visual, order: order.get(asset.id) })
  }
  return matches.sort((left, right) => right.score - left.score || Number(right.portable) - Number(left.portable) || left.order - right.order)
}

function shortlist(index, input, limited) {
  const { limit, limits, formats, filters: { types } } = input
  const result = { assets: [], types, limits, examined: 0, rejected: 0, limited }
  const considered = new Set()
  function add({ asset, reasons, portable, visual }) {
    considered.add(asset.id)
    const validation = index.projectQuality(asset, limits)
    result.examined++
    if (['fail', 'unknown'].includes(validation.status)) {
      result.rejected++
      return false
    }
    const proof = reasons.slice(0, 5).map(({ weight, ...reason }) => reason)
    const visualEvidence = visual && reasons.some(reason => reason.source === 'visual')
    result.assets.push({ ...asset, reasons: proof, ...(visualEvidence && { visualEvidence: {
      language: visual.language, model: visual.model, analyzedAt: visual.analyzedAt,
    } }),
      checks: validation.checks, ...(formats && { defoldFormat: portable ? 'candidate' : 'conversion-required' }) })
    return result.assets.length === limit
  }
  return { result, considered, add }
}

export function recommendAssets(index, project, options) {
  const input = recommendationInput(project, options)
  const records = index.projects.candidates(input.scope, input.filters)
  const { result, add } = shortlist(index, input, records.length > searchLimit)
  for (const candidate of rankedCandidates(input, records.slice(0, searchLimit))) {
    if (add(candidate)) break
  }
  return result
}

export async function recommendAssetsWithVisualReports(index, project, options, signal) {
  const input = recommendationInput(project, options)
  const records = index.projects.candidates(input.scope, input.filters)
  const reports = index.projects.candidates(input.scope, { ...input.filters, visual: true })
  const { result, considered, add } = shortlist(index, input, records.length > searchLimit || reports.length > searchLimit)
  for (const candidate of rankedCandidates(input, [...records.slice(0, searchLimit), ...reports.slice(0, searchLimit)])) {
    signal?.throwIfAborted()
    if (considered.has(candidate.asset.id)) continue
    if (candidate.visual && !await verifyVisualCandidate(index, candidate, input.scope, signal)) continue
    if (add(candidate)) break
  }
  signal?.throwIfAborted()
  return result
}
