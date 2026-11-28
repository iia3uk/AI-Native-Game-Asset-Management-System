import { z } from 'zod'
import { recommendProject } from '../../core/catalog/projects/recommend.mjs'
import { projectExportPlan } from '../../core/catalog/projects/export-plan.mjs'
import { planShortlist } from '../../core/catalog/assistant/shortlist.mjs'

const uuid = z.string().uuid()
const limit = z.number().int().min(1).max(15).default(15)
const offset = z.number().int().min(0).max(1_000_000).default(0)
const paging = { limit, offset }

export function registerProjectTools(tool, index, { libraryIds, importDirectory, env, summary }) {
  const projectIds = z.array(uuid).max(100).parse(
    (env.ASSET_VIEWER_MCP_PROJECTS ?? '').split(',').map(value => value.trim()).filter(Boolean))
  const allowed = id => {
    if (!projectIds.includes(id)) throw new Error('Project unavailable.')
    return id
  }
  const project = record => {
    const { libraryIds: visible, ...rest } = record
    return { ...rest, libraryIds: libraryIds === undefined ? visible : visible.filter(id => libraryIds.includes(id)) }
  }
  const match = asset => ({ ...summary(asset), reasons: asset.reasons, checks: asset.checks })
  tool('list_game_projects', 'List explicitly authorized game projects.', paging,
    args => index.projects.list({ ...args, projectIds, libraryIds }))
  tool('get_game_project', 'Read settings and collection summaries for an authorized game project.',
    { id: uuid }, ({ id }) => ({ project: project(index.projects.get(allowed(id))),
      collections: index.projects.collections(id, { libraryIds }) }))
  tool('recommend_project_assets', 'Find local catalog assets matching a project brief and its technical budgets.',
    { id: uuid, q: z.string().max(300).optional(), limit }, ({ id, ...args }) => {
      const result = recommendProject(index, allowed(id), { ...args, libraryIds })
      return { ...result, assets: result.assets.map(match) }
    })
  tool('plan_project_shortlist', 'Group local asset recommendations by task for an authorized project. Provide up to six tasks on separate lines.',
    { id: uuid, brief: z.string().min(1).max(1200) }, ({ id, brief }) => {
      const plan = planShortlist(index, { projectId: allowed(id), brief }, { libraryIds })
      return { ...plan, groups: plan.groups.map(group => ({ ...group, assets: group.assets.map(match) })) }
    })
  tool('list_project_collection', 'Read the authorized assets saved in a project collection.',
    { id: uuid, collectionId: uuid, ...paging }, ({ id, collectionId, ...args }) => {
      const page = index.projects.members(allowed(id), collectionId, { ...args, libraryIds })
      return { ...page, assets: page.assets.map(asset => ({ ...summary(asset), available: asset.available })) }
    })
  tool('plan_project_export', 'Prepare a read-only dependency and budget plan for part of a project collection.',
    { id: uuid, collectionId: uuid, limit: z.number().int().min(1).max(4).default(4), offset },
    ({ id, collectionId, ...args }) => projectExportPlan(index, allowed(id), collectionId, { ...args, libraryIds, importDirectory }))
}
