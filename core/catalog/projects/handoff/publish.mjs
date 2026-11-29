import { rename } from 'node:fs/promises'
import { join } from 'node:path'
import { writeDefoldResources } from '../../../engines/defold/resources.mjs'
import { buildDefoldHandoff } from '../../../engines/defold/bob.mjs'
import { selectDefoldBob } from '../../../engines/defold/builder-selection.mjs'
import { IndexConflictError, IndexInputError } from '../../../index/index-errors.mjs'
import { createDirectory, removeDirectory } from '../../../packages/export/directories.mjs'
import { verifyExportDestination, verifyExportSpace } from '../../../packages/export/plan.mjs'
import { packageHashPattern } from '../../../packages/source.mjs'
import { prepareProjectHandoff } from './plan.mjs'
import { automaticHandoffName, reusableHandoff } from './reuse.mjs'
import { copyHandoffMedia } from './copy.mjs'
import { writeHandoffManifest } from './manifest.mjs'

const stale = () => new IndexConflictError('План передачи изменился. Проверьте его снова.', { code: 'project-handoff-stale' })

export async function projectHandoff(index, projectId, collectionId, input, {
  protectedRoots = [], preview, signal, libraryIds, engine, importDirectory, automatic, beforePublish, trackStages,
  automationProfile,
} = {}) {
  if (!preview && (typeof input?.key !== 'string' || !packageHashPattern.test(input.key))) {
    throw new IndexInputError('Проверьте план перед передачей файлов.', { code: 'project-handoff-review' })
  }
  const deadline = AbortSignal.timeout(10 * 60_000)
  const task = signal ? AbortSignal.any([signal, deadline]) : deadline
  try {
    const selected = index.projects.get(projectId)
    const bob = selected.engine === 'defold' ? await selectDefoldBob(automationProfile ?? selected, task) : null
    if (automationProfile?.defoldTarget && !bob) {
      throw new IndexInputError('Для выбранной версии Defold настройте локальный Bob.', { code: 'automation-defold-builder-missing' })
    }
    const prepare = () => prepareProjectHandoff(index, projectId, collectionId, input?.destination, protectedRoots, task, {
      bob, libraryIds, engine, importDirectory, checkSpace: !automatic, automationProfile,
    })
    const { plan, manifest, destination, files } = await prepare()
    if (preview) return plan
    if (plan.key !== input.key) throw stale()
    if (!plan.ready) throw new IndexInputError('В плане нет готовых файлов для передачи.', { code: 'project-handoff-empty' })
    if (automatic) {
      const reused = await reusableHandoff(destination, plan, manifest, task)
      if (reused) return reused
      await verifyExportSpace(destination.path, plan.bytes)
    }
    await verifyExportDestination(destination)
    const stage = await createDirectory(join(destination.path, '.asset-viewer-project-'))
    let reservation
    let directory
    try {
      trackStages?.([stage])
      await copyHandoffMedia(stage, files, task)
      const native = manifest.native ? await writeDefoldResources(stage, manifest, task) : undefined
      if (native && bob) Object.assign(native, await buildDefoldHandoff(stage, native, bob, task))
      const complete = { ...manifest, ...(native && { native }), ...(automatic && { handoffKey: plan.key }) }
      await verifyExportDestination(stage)
      const payload = stage.path
      await writeHandoffManifest(payload, complete, task)
      if ((await prepare()).plan.key !== plan.key) throw stale()
      await verifyExportDestination(destination)
      if (automatic) {
        // The wrapper and its nonempty handoff become visible in one rename.
        reservation = await createDirectory(join(destination.path, '.asset-viewer-defold-'))
        trackStages?.([stage, reservation])
        const collection = join(reservation.path, 'Handoff')
        await verifyExportDestination(stage)
        await verifyExportDestination(reservation)
        await rename(payload, collection)
        await verifyExportDestination(destination)
        await verifyExportDestination(reservation)
        await beforePublish?.()
        task.throwIfAborted()
        const target = join(destination.path, automaticHandoffName(plan.key))
        try { await rename(reservation.path, target) }
        catch (error) {
          if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(error.code)) throw error
          const reused = await reusableHandoff(destination, plan, manifest, task)
          if (reused) return reused
          throw error
        }
        directory = join(target, 'Handoff')
        return { ...plan, directory, native }
      }
      reservation = await createDirectory(join(destination.path, 'AssetViewer-' + manifest.project.engine + '-'))
      await verifyExportDestination(destination)
      await verifyExportDestination(reservation)
      await verifyExportDestination(stage)
      if (beforePublish) await beforePublish()
      task.throwIfAborted()
      const target = join(reservation.path, 'Handoff')
      await rename(stage.path, target)
      directory = target
      return { ...plan, directory, ...(native && { native }) }
    } finally {
      if (!directory) {
        await removeDirectory(destination, stage)
        await removeDirectory(destination, reservation)
      }
    }
  } catch (error) {
    if (deadline.aborted) throw new IndexConflictError('Истекло время передачи файлов.', { code: 'project-handoff-timeout' })
    if (error.code === 'ENOSPC') throw new IndexConflictError('Недостаточно свободного места для передачи.', { code: 'export-space' })
    throw error
  }
}
