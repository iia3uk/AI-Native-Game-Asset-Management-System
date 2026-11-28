import { recommendProject } from '../catalog/projects/recommend.mjs'
import { projectExportPlan } from '../catalog/projects/export-plan.mjs'
import { projectHandoff } from '../catalog/projects/handoff/publish.mjs'
import { readDefoldProject } from '../engines/defold/project.mjs'

export async function projectRoute(index, request, response, id, action, params, { json, body, importDirectory, protectedRoots, signal }) {
  const method = request.method
  const projects = index.projects
  const collection = params.get('collection')
  const page = { limit: Number(params.get('limit') ?? 24), offset: Number(params.get('offset') ?? 0) }
  if (method === 'GET') {
    if (!id && !action) return json(response, 200, projects.list(page))
    if (id && !action) return json(response, 200, { project: projects.get(id), collections: projects.collections(id) })
    if (id && action === 'recommend') return json(response, 200, recommendProject(index, id, {
      q: params.get('q') ?? '', type: params.get('type') ?? '', limit: page.limit,
    }))
    if (id && action === 'members') return json(response, 200, projects.members(id, collection, page))
    if (id && action === 'export-plan') return json(response, 200, await projectExportPlan(index, id, collection, {
      ...page, limit: Number(params.get('limit') ?? 12), importDirectory,
    }))
  }
  if (method === 'POST') {
    const input = await body(request).catch(() => null)
    if (!action) {
      if (input?.engine === 'defold' && input.defoldProject) {
        const { file } = await readDefoldProject(input.defoldProject, { signal, scanResources: false })
        input.defoldProject = file
      }
      return json(response, id ? 200 : 201, { project: projects.save(input, id || null) })
    }
    if (id && action === 'defold-resources') {
      const project = projects.get(id)
      const timeout = AbortSignal.timeout(15_000)
      const { resources, counts, ...report } = await readDefoldProject(project.defoldProject, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      })
      return json(response, 200, { ...report, counts, total: resources.length, resources: resources.slice(0, 20) })
    }
    if (id && action === 'collections') return json(response, 201, { collection: projects.createCollection(id, input?.name) })
    if (id && action === 'members') return json(response, 200, projects.updateMembers(id, collection, input))
    if (id && ['handoff-plan', 'handoff'].includes(action)) {
      const preview = action === 'handoff-plan'
      const result = await projectHandoff(index, id, collection, input, { protectedRoots, preview, signal, importDirectory })
      return json(response, preview ? 200 : 201, result)
    }
  }
  return json(response, 404, { error: 'Маршрут отсутствует.' })
}
