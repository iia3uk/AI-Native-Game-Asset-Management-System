import { join } from 'node:path'
import { mkdir, open, rename, rmdir, stat } from 'node:fs/promises'
import { fileInfo } from '../../files/asset-files.mjs'
import { readVerifiedFile } from '../../files/read-verified.mjs'
import { IndexConflictError, IndexInputError } from '../../index/index-errors.mjs'
import { cleanupProjectProtected } from '../cleanup/project-guard.mjs'
import { createDirectory, removeDirectory } from '../export/directories.mjs'
import { exportDestination, verifyExportDestination, verifyExportSpace } from '../export/plan.mjs'
import { changedArchiveSource, unityArchiveMetadata, verifyArchiveLayout } from './source.mjs'
import { archiveDocument, verifyOriginalArchive } from './verify.mjs'

export async function publishOriginalArchive(context, output, protectedRoots, signal) {
  const { source, sourceRoot, importRoot, identity, files } = context
  const destination = await exportDestination(output, [...protectedRoots, sourceRoot, importRoot])
  if (await cleanupProjectProtected(join(destination.path, 'Archive'), signal)) {
    throw new IndexInputError('Выберите папку архива вне игрового проекта.')
  }
  const sourceLocation = { path: sourceRoot, ...await stat(sourceRoot) }
  await verifyExportDestination(sourceLocation)
  await verifyArchiveLayout(context, sourceRoot, source, signal)
  const { metadata: supplemental } = await unityArchiveMetadata(context, sourceRoot, signal)
  const bytes = files.reduce((total, file) => total + file.size, 0) +
    supplemental.reduce((total, { file }) => total + file.info.size, 0)
  await verifyExportSpace(destination.path, bytes)
  await verifyExportDestination(destination)
  const reservation = await createDirectory(join(destination.path, 'AssetViewer-Archive-'))
  let stage
  let published = false
  try {
    await verifyExportDestination(reservation)
    stage = await createDirectory(join(reservation.path, '.writing-'))
    const native = join(stage.path, 'Source')
    await mkdir(native)
    const nativeLocation = { path: native, ...await stat(native) }
    for (const file of files) {
      const original = await fileInfo(sourceRoot, file.name)
      if (!original || original.info.size !== file.size) throw changedArchiveSource()
      const copied = await copy(original, file.name)
      if (copied.sha256 !== file.sha256) throw changedArchiveSource()
    }
    const metadata = []
    for (const { file, name } of supplemental) metadata.push(await copy(file, name))
    await verifyExportDestination(stage)
    const handle = await open(join(stage.path, archiveDocument), 'wx', 0o600)
    try {
      await handle.writeFile(JSON.stringify({ version: 1, source: identity, files, metadata }, null, 2) + '\n', { signal })
      await handle.sync()
    } finally { await handle.close() }
    const report = await verifyOriginalArchive(context, stage.path, signal)
    signal.throwIfAborted()
    await verifyExportDestination(sourceLocation)
    await verifyExportDestination(destination)
    await verifyExportDestination(reservation)
    await verifyExportDestination(stage)
    const directory = join(reservation.path, 'Archive')
    await rename(stage.path, directory)
    published = true
    return { ...report, directory }

    async function copy(file, name) {
      await verifyExportDestination(sourceLocation)
      await verifyExportDestination(stage)
      await verifyExportDestination(nativeLocation)
      const saved = await readVerifiedFile(sourceRoot, file, { temporary: join(native, name),
        signal, changed: changedArchiveSource, sync: true })
      return { name, size: saved.size, sha256: saved.hash }
    }
  } catch (error) {
    if (error.code === 'ENOSPC') throw new IndexConflictError('Недостаточно свободного места для архива.')
    throw error
  } finally {
    if (!published) {
      await removeDirectory(destination, stage)
      // Do not remove unexpected content in the reservation.
      await verifyExportDestination(destination).then(() => verifyExportDestination(reservation))
        .then(() => rmdir(reservation.path)).catch(() => {})
    }
  }
}
