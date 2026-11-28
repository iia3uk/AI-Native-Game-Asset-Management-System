import { automationPreset } from '../processing/automation/preset.mjs'
import { saveAutomation } from '../processing/automation/defold-destination.mjs'

export async function automationRoute(index, request, response, id, action, params, { json, body, ignoredPaths, protectedRoots, refresh }) {
  const automation = index.automations
  if (request.method === 'GET') {
    if (!id) return json(response, 200, automation.status(params.get('library')))
    if (action === 'jobs') return json(response, 200, automation.jobs(id, Number(params.get('limit') ?? 30),
      Number(params.get('offset') ?? 0)))
    if (!action) {
      const run = automation.get(id)
      if (run) return json(response, 200, { run })
    }
  }
  if (request.method === 'POST') {
    if (id === 'preset' && !action) {
      return json(response, 200, automationPreset(await body(request).catch(() => null)))
    }
    if (!id) {
      const input = await body(request).catch(() => null)
      const state = await saveAutomation(index, input?.libraryId, input, ignoredPaths, protectedRoots)
      refresh()
      return json(response, 200, state)
    }
    if (['start', 'retry', 'cancel'].includes(action)) {
      const run = automation[action](id)
      refresh()
      return json(response, action === 'cancel' ? 200 : 202, { run })
    }
  }
  return json(response, 404, { error: 'Маршрут отсутствует.' })
}
