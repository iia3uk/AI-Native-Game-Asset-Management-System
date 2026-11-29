import { prepareDefoldPackage } from '../../catalog/projects/handoff/package.mjs'
import { projectHandoff } from '../../catalog/projects/handoff/publish.mjs'
import { IndexConflictError, IndexInputError } from '../../index/index-errors.mjs'
import { exportDestination } from '../../packages/export/plan.mjs'
import { verifyDefoldDestination } from './defold-destination.mjs'

export async function automationDefold(index, runId, { importDirectory, destination, protectedRoots, signal }) {
  const run = index.automations.get(runId)
  if (!run?.finishedAt) throw new IndexInputError('Выберите завершённый запуск автоматизации.')
  let target
  if (destination !== undefined) {
    target = await exportDestination(destination, [...protectedRoots, ...index.libraries().map(library => library.root),
      ...index.packageStorage.paths()])
  }
  return prepareDefoldExports(index, runId, { importDirectory, destination, protectedRoots, signal, target })
}

export async function prepareDefoldExports(index, runId, {
  importDirectory, destination, protectedRoots, signal, target, renew, trackStages,
}) {
  const automationProfile = index.automations.get(runId)?.defoldProfile
  const automatic = Boolean(renew)
  const beforePublish = target ? async () => {
    signal.throwIfAborted()
    await verifyDefoldDestination(target)
    renew?.()
    signal.throwIfAborted()
  } : undefined
  if (beforePublish) await beforePublish()
  const packages = []
  let offset = 0
  do {
    signal.throwIfAborted()
    const { jobs, nextOffset } = index.automations.jobs(runId, 100, offset)
    packages.push(...jobs.filter(job => job.type === 'package-import' && job.status === 'completed'))
    offset = nextOffset
  } while (offset !== null)
  const projects = []
  const issues = []
  const problem = (error, details) => {
    signal.throwIfAborted()
    if (!(error instanceof IndexInputError) && !(error instanceof IndexConflictError)) throw error
    issues.push({ ...details, error: error.message, ...(error.code && { code: error.code }) })
  }
  const options = { protectedRoots, engine: 'defold', importDirectory, signal, automatic,
    beforePublish, trackStages, automationProfile }
  for (const job of packages) {
    signal.throwIfAborted()
    let prepared
    try {
      prepared = await prepareDefoldPackage(index, job.id, importDirectory, signal)
    } catch (error) {
      problem(error, { job: job.id })
      continue
    }
    const { project, collections, reused } = prepared
    const item = { job: job.id, project: project.id, collections: collections.map(({ id }) => id), reused, exports: [] }
    projects.push(item)
    if (destination === undefined) continue
    for (const { id } of collections) {
      try {
        if (beforePublish) await beforePublish()
        const preview = await projectHandoff(index, project.id, id, { destination }, { ...options, preview: true })
        if (!preview.ready) {
          issues.push({ job: job.id, collection: id, skipped: preview.skipped, error: 'Нет ресурсов для экспорта.' })
          continue
        }
        const result = await projectHandoff(index, project.id, id, { destination, key: preview.key }, options)
        const collisionShapes = result.entries.reduce((sum, { defold }) =>
          sum + (defold?.shapes?.length ?? (defold?.box ? 1 : 0)), 0)
        const collisionWarnings = result.entries.filter(entry => entry.defold?.collisionIssues?.length).length
        const lowerLods = result.entries.filter(entry => entry.optimization).length
        item.exports.push({ directory: result.directory, collection: result.native.collection,
          objects: result.native.objects.length, skipped: result.skipped, compatibility: result.native.compatibility,
          target: result.native.target, bob: result.native.bob,
          ...(collisionShapes && { collisionShapes }), ...(collisionWarnings && { collisionWarnings }),
          ...(lowerLods && { lowerLods }),
          ...(automatic && { reused: Boolean(result.reused) }) })
      } catch (error) {
        problem(error, { job: job.id, collection: id })
      }
    }
  }
  return { runId, projects, issues, ...(automationProfile && { profile: automationProfile }) }
}
