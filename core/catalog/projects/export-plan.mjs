import { IndexConflictError } from '../../index/index-errors.mjs'
import { assetGroup } from '../relations/asset-group.mjs'
import { libraryScope, pageSize } from './settings.mjs'
import { projectBudget } from './recommend.mjs'
import { handoffProfile } from './handoff/profile.mjs'

export async function projectExportPlan(index, projectId, collectionId, {
  importDirectory, libraryIds, limit = 12, offset = 0,
} = {}) {
  pageSize(limit, offset, 20)
  const project = index.projects.get(projectId)
  const page = index.projects.members(projectId, collectionId, { libraryIds, limit, offset })
  const scope = libraryScope(project, libraryIds)
  const limits = projectBudget(project)
  const assets = []
  for (const asset of page.assets) {
    const { id, libraryId, name, path, ext, size, hash } = asset
    const source = { id, libraryId, name, path, ext, size, hash }
    if (!asset.available || !hash) {
      assets.push({ source, status: 'unavailable' })
      continue
    }
    let group
    try {
      group = await assetGroup(index, id, { importDirectory, libraryIds: scope })
    } catch (error) {
      if (!(error instanceof IndexConflictError)) throw error
    }
    if (!group) {
      assets.push({ source, status: 'rescan-required' })
      continue
    }
    const validation = index.projectQuality(asset, limits)
    const budget = project.maxFileMiB !== null && size > project.maxFileMiB * 1024 ** 2 ? 'fail' : validation.status
    assets.push({ source, status: budget === 'fail' || budget === 'unknown' || group.truncated ||
      group.issues.length || group.members.some(member => !['indexed', 'document'].includes(member.status)) ? 'review' : 'ready',
      budget, checks: validation.checks, primaryId: group.primaryId, dependencies: group.members,
      issues: group.issues, truncated: group.truncated, ...(group.origin && { package: group.origin }) })
  }
  if (index.projects.get(projectId).revision !== project.revision) {
    throw new IndexConflictError('Параметры проекта изменились. Постройте план снова.', { code: 'project-export-changed' })
  }
  return { version: 1, project: { id: project.id, name: project.name, engine: project.engine, platform: project.platform },
    handoffProfile: handoffProfile(project.engine), collection: page.collection, offset, nextOffset: page.nextOffset, assets }
}
