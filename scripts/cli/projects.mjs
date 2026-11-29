import { IndexInputError } from '../../core/index/index-errors.mjs'
import { recommendProject } from '../../core/catalog/projects/recommend.mjs'
import { projectExportPlan } from '../../core/catalog/projects/export-plan.mjs'
import { projectHandoff } from '../../core/catalog/projects/handoff/publish.mjs'
import { planShortlist } from '../../core/catalog/assistant/shortlist.mjs'
import { cliExportRoots } from './package-export.mjs'
import { readDefoldProject } from '../../core/engines/defold/project.mjs'
import { prepareDefoldPackage } from '../../core/catalog/projects/handoff/package.mjs'

export function runProjectCommand(index, paths, command, input, extra, values, page) {
  const projects = index.projects
  switch (command) {
    case 'projects': return projects.list(page(values))
    case 'project': return { project: projects.get(input), collections: projects.collections(input) }
    case 'project-save': {
      let settings
      try { settings = JSON.parse(values['set-json']) } catch {
        throw new IndexInputError('Use --set-json with a project settings object.')
      }
      return saveProject(projects, settings, input)
    }
    case 'project-collection': return projects.createCollection(input, extra)
    case 'project-members': {
      if (values.add !== undefined && values.remove !== undefined) throw new IndexInputError('Use either --add or --remove.')
      const action = values.add !== undefined ? 'add' : values.remove !== undefined ? 'remove' : null
      return action ? projects.updateMembers(input, extra, { action, assetIds: values[action].split(',').map(id => id.trim()) }) :
        projects.members(input, extra, page(values))
    }
    case 'project-recommend': return recommendProject(index, input, { q: extra, type: values.type,
      limit: page({ limit: values.limit ?? '24' }).limit })
    case 'project-shortlist': return planShortlist(index, { projectId: input, brief: extra, useVisualReports: values['visual-reports'] })
    case 'project-export-plan': return projectExportPlan(index, input, extra, { importDirectory: paths.imports,
      ...page({ ...values, limit: values.limit ?? '12' }) })
    case 'project-handoff': return runHandoff(index, paths, input, extra, values)
    case 'project-from-package': return prepareDefoldPackage(index, input, paths.imports, AbortSignal.timeout(60_000))
  }
}

async function saveProject(projects, settings, input) {
  if (settings?.engine === 'defold' && settings.defoldProject) {
    const { file } = await readDefoldProject(settings.defoldProject, { scanResources: false })
    settings.defoldProject = file
  }
  return projects.save(settings, input ?? null)
}

async function runHandoff(index, paths, projectId, collectionId, values) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  for (const event of ['SIGINT', 'SIGTERM']) process.once(event, abort)
  try {
    const key = values['plan-key']
    return await projectHandoff(index, projectId, collectionId, { destination: values.destination, key }, {
      protectedRoots: await cliExportRoots(paths), preview: key === undefined, signal: controller.signal, importDirectory: paths.imports,
    })
  } finally {
    for (const event of ['SIGINT', 'SIGTERM']) process.off(event, abort)
  }
}
