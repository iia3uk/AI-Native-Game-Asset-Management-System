import { projectBudget } from '../../catalog/projects/recommend.mjs'
import { readDefoldProject } from '../../engines/defold/project.mjs'
import { IndexConflictError, IndexInputError } from '../../index/index-errors.mjs'
import { automationError } from './errors.mjs'

function activeDefoldProject(projects, id) {
  let project
  try { project = projects.get(id) } catch (error) {
    if (!(error instanceof IndexInputError)) throw error
  }
  if (project?.engine !== 'defold' || project.archived) {
    throw automationError('defold-profile-project', 'Выберите действующий проект Defold.')
  }
  return project
}

export async function snapshotDefoldProfile(projects, id) {
  if (id === undefined) return undefined
  if (id === '') return null
  const project = activeDefoldProject(projects, id)
  const { name, revision, platform, defoldTarget, maxFileMiB } = project
  const linked = project.defoldProject && await readDefoldProject(project.defoldProject, { scanResources: false })
  return { id, name, revision, platform, limits: projectBudget(project), maxFileMiB,
    ...(defoldTarget && { defoldTarget }), ...(linked && { physics: linked.physics }) }
}

export function verifyDefoldProfile(projects, snapshot) {
  if (snapshot && activeDefoldProject(projects, snapshot.id).revision !== snapshot.revision) {
    throw automationError('defold-profile-changed', 'Настройки проекта Defold изменились. Сохраните сценарий снова.', IndexConflictError)
  }
}
