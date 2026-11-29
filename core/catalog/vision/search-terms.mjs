import { smartQuery } from '../intelligence/query.mjs'

export function visualReportTerms(report) {
  const summary = typeof report?.summary === 'string' ? report.summary.slice(0, 500) : ''
  const tags = Array.isArray(report?.tags) ? report.tags.slice(0, 8)
    .filter(tag => typeof tag === 'string').map(tag => tag.slice(0, 45)) : []
  return smartQuery([summary, ...tags].join(' ')).terms.join(' ')
}
