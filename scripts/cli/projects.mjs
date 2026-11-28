import { IndexInputError } from '../../core/index/index-errors.mjs'
import { recommendProject } from '../../core/catalog/projects/recommend.mjs'
import { projectExportPlan } from '../../core/catalog/projects/export-plan.mjs'
import { planShortlist } from '../../core/catalog/assistant/shortlist.mjs'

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
      return projects.save(settings, input ?? null)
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
    case 'project-shortlist': return planShortlist(index, { projectId: input, brief: extra })
    case 'project-export-plan': return projectExportPlan(index, input, extra, { importDirectory: paths.imports,
      ...page({ ...values, limit: values.limit ?? '12' }) })
  }
}
