export const projectsUrl = '/api/index/projects'

export async function listProjects(json, { signal, keepGoing = () => true } = {}) {
  const projects = []
  let offset = 0
  while (offset !== null && keepGoing()) {
    const page = await json(projectsUrl + '?' + new URLSearchParams({ offset, limit: 100 }), { signal })
    projects.push(...page.projects)
    offset = page.nextOffset
  }
  return projects
}

export function collectionMembersUrl(projectId, collectionId) {
  return projectsUrl + '/' + projectId + '/members?' + new URLSearchParams({ collection: collectionId })
}
