import { z } from 'zod'
import { recommendProject } from '../../core/catalog/projects/recommend.mjs'
import { projectExportPlan } from '../../core/catalog/projects/export-plan.mjs'
import { planShortlist } from '../../core/catalog/assistant/shortlist.mjs'
import { projectHandoff } from '../../core/catalog/projects/handoff/publish.mjs'
import { absolutePath } from '../../core/engines/discovery-files.mjs'
import { cliExportRoots } from './package-export.mjs'

const uuid = z.string().uuid()
const limit = z.number().int().min(1).max(15).default(15)
const offset = z.number().int().min(0).max(1_000_000).default(0)
const paging = { limit, offset }

export function registerProjectTools(tool, index, { libraryIds, paths, env, summary }) {
  const projectIds = z.array(uuid).max(100).parse(
    (env.ASSET_VIEWER_MCP_PROJECTS ?? '').split(',').map(value => value.trim()).filter(Boolean))
  const allowed = id => {
    if (!projectIds.includes(id)) throw new Error('Project unavailable.')
    return id
  }
  const project = record => {
    const { libraryIds: visible, defoldProject, ...rest } = record
    return { ...rest, ...(defoldProject && { defoldLinked: true }),
      libraryIds: libraryIds === undefined ? visible : visible.filter(id => libraryIds.includes(id)) }
  }
  const match = asset => ({ ...summary(asset), reasons: asset.reasons, checks: asset.checks, defoldFormat: asset.defoldFormat,
    visualEvidence: asset.visualEvidence })
  tool('list_game_projects', 'List explicitly authorized game projects.', paging,
    args => {
      const page = index.projects.list({ ...args, projectIds, libraryIds })
      return { ...page, projects: page.projects.map(project) }
    })
  tool('get_game_project', 'Read settings and collection summaries for an authorized game project.',
    { id: uuid }, ({ id }) => ({ project: project(index.projects.get(allowed(id))),
      collections: index.projects.collections(id, { libraryIds }) }))
  tool('recommend_project_assets', 'Find local catalog assets matching a project brief and its technical budgets.',
    { id: uuid, q: z.string().max(300).optional(), limit }, ({ id, ...args }) => {
      const result = recommendProject(index, allowed(id), { ...args, libraryIds })
      return { ...result, assets: result.assets.map(match) }
    })
  tool('plan_project_shortlist', 'Group local asset recommendations by task for an authorized project. Provide up to six tasks on separate lines. Optionally match saved visual reports offline.',
    { id: uuid, brief: z.string().min(1).max(1200), useVisualReports: z.boolean().default(false) },
    async ({ id, brief, useVisualReports }) => {
      const plan = await planShortlist(index, { projectId: allowed(id), brief, useVisualReports }, { libraryIds })
      return { ...plan, groups: plan.groups.map(group => ({ ...group, assets: group.assets.map(match) })) }
    })
  tool('list_project_collection', 'Read the authorized assets saved in a project collection.',
    { id: uuid, collectionId: uuid, ...paging }, ({ id, collectionId, ...args }) => {
      const page = index.projects.members(allowed(id), collectionId, { ...args, libraryIds })
      return { ...page, assets: page.assets.map(asset => ({ ...summary(asset), available: asset.available })) }
    })
  tool('plan_project_export', 'Prepare a read-only dependency and budget plan for part of a project collection.',
    { id: uuid, collectionId: uuid, limit: z.number().int().min(1).max(4).default(4), offset },
    ({ id, collectionId, ...args }) => projectExportPlan(index, allowed(id), collectionId, {
      ...args, libraryIds, importDirectory: paths.imports,
    }))

  const destination = absolutePath(env.ASSET_VIEWER_MCP_DEFOLD_EXPORT)
  if (destination && projectIds.length && libraryIds?.length) {
    const selection = { id: uuid, collectionId: uuid }
    const handoff = async ({ id, collectionId, key }) => projectHandoff(index, allowed(id), collectionId, { destination, key }, {
      engine: 'defold', libraryIds, preview: key === undefined, protectedRoots: await cliExportRoots(paths),
      importDirectory: paths.imports,
    })
    tool('plan_defold_collection', 'Review a Defold collection export to the operator-configured folder. Ask the user to confirm the result.',
      selection, async args => {
        const plan = await handoff(args)
        return { key: plan.key, ready: plan.ready, skipped: plan.skipped, files: plan.files.length, bytes: plan.bytes,
          collection: plan.native.collection, compatibility: plan.native.compatibility,
          target: plan.native.target, bob: plan.native.bob,
          issues: plan.entries.filter(item => item.issue).map(item => ({ id: item.source.id, issue: item.issue })) }
      })
    tool('export_defold_collection', 'Create a new local Defold export folder after the user approves the current plan.',
      { ...selection, key: z.string().regex(/^[a-f\d]{64}$/) }, async args => {
        const report = await handoff(args)
        return { directory: report.directory, collection: report.native.collection,
          objects: report.native.objects.length, compatibility: report.native.compatibility,
          target: report.native.target, bob: report.native.bob }
      }, undefined, { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false })
  }
}
