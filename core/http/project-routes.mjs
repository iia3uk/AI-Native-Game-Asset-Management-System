import { recommendProject } from '../catalog/projects/recommend.mjs'
import { projectExportPlan } from '../catalog/projects/export-plan.mjs'

export async function projectRoute(index, request, response, id, action, params, { json, body, importDirectory }) {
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
    if (!action) return json(response, id ? 200 : 201, { project: projects.save(input, id || null) })
    if (id && action === 'collections') return json(response, 201, { collection: projects.createCollection(id, input?.name) })
    if (id && action === 'members') return json(response, 200, projects.updateMembers(id, collection, input))
  }
  return json(response, 404, { error: 'Маршрут отсутствует.' })
}
