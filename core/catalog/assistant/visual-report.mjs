import { IndexConflictError, IndexInputError } from '../../index/index-errors.mjs'
import { libraryScope, projectId } from '../projects/settings.mjs'
import { savedPreviewReport } from '../vision/catalog.mjs'

export async function assistantVisualReport(index, { asset, project: id, revision, language }) {
  const assetId = projectId(asset)
  if (id === null) {
    if (revision !== null) throw new IndexInputError('Укажите проект для проверки ревизии.', { code: 'project-changed' })
    return savedPreviewReport(index, assetId, { language, fallback: true })
  }
  const current = index.projects.get(id)
  const verifyRevision = project => {
    if (project.archived || String(project.revision) !== revision) {
      throw new IndexConflictError('Проект изменился. Повторите подбор ассетов.', { code: 'project-changed' })
    }
  }
  verifyRevision(current)
  const report = await savedPreviewReport(index, assetId, { language, libraryIds: libraryScope(current), fallback: true })
  verifyRevision(index.projects.get(id))
  return report
}
