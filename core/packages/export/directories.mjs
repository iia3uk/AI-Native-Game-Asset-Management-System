import { mkdtemp, rm, stat } from 'node:fs/promises'
import { verifyExportDestination } from './plan.mjs'

export async function createDirectory(prefix) {
  const path = await mkdtemp(prefix)
  const { dev, ino } = await stat(path)
  return { path, dev, ino }
}

export async function removeDirectory(destination, directory) {
  if (!directory) return
  // A replaced destination or child must never turn cleanup into deletion of another tree.
  try {
    await verifyExportDestination(destination)
    await verifyExportDestination(directory)
  } catch { return }
  await rm(directory.path, { recursive: true, force: true, maxRetries: 3 })
}
