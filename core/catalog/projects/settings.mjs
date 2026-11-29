import { validateQualityLimits } from '../../analysis/quality-profiles.mjs'
import { IndexInputError } from '../../index/index-errors.mjs'
import { defoldProjectFile } from '../../engines/defold/project.mjs'
import { defoldBuildTarget } from '../../engines/defold/build-target.mjs'

export const projectEngines = ['defold', 'unity', 'unreal', 'godot', 'other']
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/

export function projectId(id) {
  if (typeof id !== 'string' || !uuid.test(id)) throw new IndexInputError('Некорректный идентификатор.', { code: 'project-invalid-id' })
  return id
}

export function projectIds(value, max = 100) {
  if (!Array.isArray(value) || value.length > max) throw new IndexInputError('Некорректный список идентификаторов.', { code: 'project-invalid-ids' })
  return [...new Set(value.map(projectId))]
}

export function projectText(value, max, required = false) {
  if (typeof value !== 'string' || value.length > max || /[\x00-\x08\x0e-\x1f\x7f]/.test(value) ||
      (required && !value.trim())) throw new IndexInputError('Некорректное текстовое поле проекта.', { code: 'project-invalid-text' })
  return value.trim()
}

export function pageSize(limit, offset, max = 100) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > max || !Number.isSafeInteger(offset) || offset < 0) {
    throw new IndexInputError('Некорректная страница проекта.', { code: 'project-invalid-page' })
  }
}

export function projectSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new IndexInputError('Укажите параметры проекта.', { code: 'project-settings-required' })
  }
  const { name, archived = false, engine = 'other', genre = '', style = '', platform = '', brief = '',
    libraryIds = [], limits = {}, maxFileMiB = null } = input
  if (!projectEngines.includes(engine) || typeof archived !== 'boolean' ||
      (maxFileMiB !== null && (!Number.isSafeInteger(maxFileMiB) || maxFileMiB < 1 || maxFileMiB > 4096))) {
    throw new IndexInputError('Некорректный движок, статус или размер файла.', { code: 'project-invalid-settings' })
  }
  const nativeProject = engine === 'defold' && input.defoldProject ? defoldProjectFile(input.defoldProject) : null
  const target = engine === 'defold' ? defoldBuildTarget(input.defoldTarget) : null
  return { name: projectText(name, 80, true), archived, libraryIds: projectIds(libraryIds),
    settings: { engine, genre: projectText(genre, 80), style: projectText(style, 80), platform: projectText(platform, 80),
      brief: projectText(brief, 1200), limits: validateQualityLimits(limits), maxFileMiB,
      ...(nativeProject && { defoldProject: nativeProject }), ...(target && { defoldTarget: target }) } }
}

export function libraryScope(project, permitted) {
  const selected = project.libraryIds
  if (permitted === undefined) return selected.length ? selected : undefined
  const permittedIds = projectIds(permitted)
  return selected.length ? selected.filter(id => permittedIds.includes(id)) : permittedIds
}

export function filterLibraries(ids, qualifier = 'a.library_id') {
  if (ids === undefined) return { filter: '', args: [] }
  return { filter: ids.length ? ' AND ' + qualifier + ' IN (' + ids.map(() => '?').join(',') + ')' : ' AND 0', args: ids }
}
