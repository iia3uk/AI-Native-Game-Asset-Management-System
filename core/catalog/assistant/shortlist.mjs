import { IndexConflictError, IndexInputError } from '../../index/index-errors.mjs'
import { recommendAssets, recommendAssetsWithVisualReports } from '../projects/recommend.mjs'
import { projectText } from '../projects/settings.mjs'

const defaultScope = { style: '', genre: '', brief: '', limits: {}, libraryIds: [], maxFileMiB: null }
const taskLimit = 6
const resultLimit = 6

export async function planShortlist(index, input, { libraryIds, signal } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !['brief', 'projectId', 'useVisualReports'].includes(key))) {
    throw new IndexInputError('Укажите описание задач и игровой проект при необходимости.')
  }
  const { useVisualReports = false } = input
  if (typeof useVisualReports !== 'boolean') throw new IndexInputError('Некорректный параметр визуального подбора.')
  const brief = projectText(input.brief, 1200, true)
  const tasks = [...new Set(brief.split(/\r\n?|\n/).map(line =>
    line.trim().replace(/^(?:[-*•]|\d+[.)])\s+/u, '')).filter(Boolean))]
  if (!tasks.length || tasks.length > taskLimit || tasks.some(line => line.length > 300)) {
    throw new IndexInputError('Введите до 6 задач по 300 знаков, по одной на строку.')
  }
  const project = input.projectId == null ? null : index.projects.get(input.projectId)
  if (project?.archived) throw new IndexConflictError('Выберите активный проект.')
  const scope = project ?? defaultScope
  const groups = []
  for (const query of tasks) {
    signal?.throwIfAborted()
    const options = { q: query, limit: resultLimit, libraryIds }
    const results = useVisualReports ? await recommendAssetsWithVisualReports(index, scope, options, signal) :
      recommendAssets(index, scope, options)
    groups.push({ query, ...results })
  }
  if (project && useVisualReports && index.projects.get(project.id).revision !== project.revision) {
    throw new IndexConflictError('Проект изменился. Повторите подбор ассетов.', { code: 'project-changed' })
  }
  const covered = groups.filter(group => group.assets.length).length
  return {
    project: project ? { id: project.id, revision: project.revision, name: project.name, maxFileMiB: project.maxFileMiB } : null,
    groups, covered, total: groups.length, ...(useVisualReports && { useVisualReports }),
  }
}
