import { tmpdir } from 'node:os'
import { prepareProjectHandoff } from '../../../catalog/projects/handoff/plan.mjs'
import { IndexConflictError, IndexInputError } from '../../../index/index-errors.mjs'
import { baseProfile } from '../bob.mjs'
import { selectDefoldBob } from '../builder-selection.mjs'
import { editorBuild, importIndexedMedia } from './import-indexed.mjs'

export async function importIndexedDefoldCollection(index, projectId, collectionId, project, options) {
  const workspace = index.projects.get(projectId)
  const build = editorBuild(options)
  const target = workspace.defoldTarget
  if (workspace.engine !== 'defold' || workspace.archived) {
    throw new IndexInputError('Выберите коллекцию действующего проекта Defold.')
  }
  if (target && build && (target.version !== build.version || target.sha1 && build.sha1 && target.sha1 !== build.sha1)) {
    throw new IndexConflictError('Сборка редактора отличается от версии Defold в настройках проекта Asset Viewer.', {
      code: 'defold-editor-target-mismatch',
    })
  }
  const builder = await selectDefoldBob({ ...workspace, defoldTarget: target?.sha1 ? target : build ?? target }, options.signal)
  return importIndexedMedia(index, project, options, builder, async ({ physics, matched, roots, destination }) => {
    const { plan, manifest, files } = await prepareProjectHandoff(index, projectId, collectionId, tmpdir(),
      [...roots, destination.path], options.signal, {
        bob: builder, engine: 'defold', importDirectory: options.importDirectory, checkSpace: false,
        editor: { physics, version: build?.version },
      })
    if (manifest.project.revision !== workspace.revision) {
      throw new IndexConflictError('Проект Asset Viewer изменился. Проверьте импорт снова.')
    }
    if (!matched) manifest.native.profile = baseProfile
    return { manifest, files, bytes: plan.bytes, collection: true }
  })
}
