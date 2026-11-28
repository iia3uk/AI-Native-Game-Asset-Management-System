import { basename, join } from 'node:path'
import { opendir, stat } from 'node:fs/promises'
import { checkedPath, fileInfo, inside, readBoundedText } from '../../files/asset-files.mjs'
import { sameSource } from '../../files/hash.mjs'
import { verifiedCleanupFile } from '../cleanup/files.mjs'
import { verifyExportDestination } from '../export/plan.mjs'
import { archiveMetadataLimit, archiveNameKey, changedArchiveSource, matchesArchiveFile, unityArchiveMetadata,
  validArchiveFile, verifyArchiveLayout } from './source.mjs'

export const archiveDocument = 'archive.json'

export async function verifyOriginalArchive(context, directory, signal) {
  if (inside(context.sourceRoot, directory) || inside(context.importRoot, directory)) throw changedArchiveSource()
  const location = { path: directory, ...await stat(directory) }
  await verifyExportDestination(location)
  const text = await readBoundedText(directory, archiveDocument, archiveMetadataLimit)
  let receipt
  try { receipt = JSON.parse(text) } catch { throw changedArchiveSource() }
  const { identity, files } = context
  if (receipt?.version !== 1 || receipt.source?.format !== identity.format || receipt.source?.name !== identity.name ||
      receipt.source?.sha256 !== identity.sha256 || !Array.isArray(receipt.files) || !Array.isArray(receipt.metadata) ||
      receipt.files.length !== files.length || !files.every((file, index) => matchesArchiveFile(receipt.files[index], file)) ||
      receipt.metadata.length > (identity.format === 'unityfs' ? files.length : 0) ||
      !receipt.metadata.every(file => validArchiveFile(file) && file.size <= archiveMetadataLimit &&
        files.some(native => file.name === native.name + '.manifest'))) throw changedArchiveSource()
  const records = [...files, ...receipt.metadata]
  if (new Set(records.map(file => archiveNameKey(file.name))).size !== records.length) throw changedArchiveSource()

  const root = await checkedPath(directory, 'Source')
  if (!root) throw changedArchiveSource()
  const sourceLocation = { path: root, ...await stat(root) }
  await verifyExportDestination(sourceLocation)
  const remaining = new Set(records.map(({ name }) => name))
  for await (const entry of await opendir(root)) {
    signal.throwIfAborted()
    if (!entry.isFile() || !remaining.delete(entry.name)) throw changedArchiveSource()
  }
  if (remaining.size) throw changedArchiveSource()
  const verified = []
  for (const file of records) {
    const copy = await verifiedCleanupFile(root, file.name, file, signal)
    const original = await fileInfo(context.sourceRoot, file.name)
    if (!copy || (original?.info.dev === copy.info.dev && original.info.ino === copy.info.ino)) throw changedArchiveSource()
    verified.push(copy)
  }
  await verifyArchiveLayout(context, root, join(root, basename(context.source)), signal)
  const { missing } = await unityArchiveMetadata(context, root, signal)
  for (const copy of verified) {
    const current = await fileInfo(root, copy.path)
    if (!current || !sameSource(current.info, copy.info)) throw changedArchiveSource()
  }
  await verifyExportDestination(sourceLocation)
  await verifyExportDestination(location)
  return { directory, files: records.length, bytes: records.reduce((total, file) => total + file.size, 0),
    ...(missing.size && { missing: [...missing] }) }
}
