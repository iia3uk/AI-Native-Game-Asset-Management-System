import { labels as queueLabels } from '../../processing-queue/labels.js'
import { automationErrorText, automationLabels } from './labels.js'

const jobStatusLabel = (job, labels) => labels[job.status === 'failed' ? 'failedJob' : job.status]

export function reportLines(report, locale, number) {
  const labels = automationLabels[locale]
  const jobs = queueLabels[locale]
  const exports = report.defold?.projects.flatMap(project => project.exports) ?? []
  const collisionShapes = exports.reduce((sum, item) => sum + (item.collisionShapes ?? 0), 0)
  const collisionWarnings = exports.reduce((sum, item) => sum + (item.collisionWarnings ?? 0), 0)
  const lowerLods = exports.reduce((sum, item) => sum + (item.lowerLods ?? 0), 0)
  const skipped = exports.reduce((sum, item) => sum + (item.skipped ?? 0), 0) +
    (report.defold?.issues ?? []).reduce((sum, issue) => sum + (issue.skipped ?? 0), 0)
  const profile = report.defold?.profile
  return [
    labels.sourceFiles(number(report.scan.assets)),
    ...(report.scan.packageSourcesChanged ? [labels.changedPackages(number(report.scan.packageSourcesChanged))] : []),
    ...(report.scan.unrealContentUnavailable ? [labels.unrealContentUnavailable] : []),
    labels.checkedLibraries(number(report.libraries - report.skipped)),
    labels.similarityCoverage(number(report.previews.indexed), number(report.previews.eligible)),
    ...report.jobs.map(job => [jobs[job.type], jobStatusLabel(job, jobs), number(job.count)].join(' · ')),
    ...(report.duplicates ? [
      labels.duplicateGroups(number(report.duplicates.bytes), number(report.duplicates.geometry), number(report.duplicates.visual)),
    ] : []),
    ...(report.defold ? [
      labels.defoldOutputs(number(exports.length)),
      ...(profile ? [labels.defoldProfileRun([profile.name, profile.platform].filter(Boolean).join(' · '))] : []),
      ...(skipped ? [labels.defoldSkipped(number(skipped))] : []),
      ...(collisionShapes ? [labels.defoldCollisionShapes(number(collisionShapes))] : []),
      ...(collisionWarnings ? [labels.defoldCollisionWarnings(number(collisionWarnings))] : []),
      ...(lowerLods ? [labels.defoldLowerLods(number(lowerLods))] : []),
      ...exports.slice(0, 12).map(item => [item.directory,
        item.target && labels.defoldTarget(item.target.version),
        item.compatibility === 'bob-build-pass' && item.bob &&
          labels.defoldBuild(item.bob.version, item.bob.platform),
        item.compatibility === 'bob-not-run' && labels.defoldUnverified,
      ].filter(Boolean).join(' · ')),
      ...report.defold.issues.slice(0, 12).map(issue => automationErrorText(locale, { code: issue.code, message: issue.error })),
    ] : []),
  ]
}

export function jobLines(jobs, locale) {
  const labels = queueLabels[locale]
  return jobs.map(job => [
    labels[job.type], job.format === 'unreal-content' && job.source === '.' ? labels.wholeLibrary : job.source || job.assetName || job.library,
    job.format === 'unreal-content' ? labels.unrealContent : job.format, job.exportFormats?.toUpperCase(),
    job.editorVersion && 'Unity ' + job.editorVersion,
    jobStatusLabel(job, labels), job.error,
  ].filter(Boolean).join(' · '))
}
