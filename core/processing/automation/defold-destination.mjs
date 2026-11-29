import { lstat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { exportDestination, verifyExportDestination } from '../../packages/export/plan.mjs'
import { automationError } from './errors.mjs'
import { snapshotDefoldProfile } from './defold-profile.mjs'

export async function verifyDefoldDestination(destination) {
  await verifyExportDestination(destination)
  for (let path = destination.path;; path = dirname(path)) {
    const project = await lstat(join(path, 'game.project')).catch(error => {
      if (error.code !== 'ENOENT') throw error
      return null
    })
    if (project) throw automationError('defold-game-project', 'Выберите папку вне проекта Defold.')
    if (path === dirname(path)) break
  }
}

export async function saveAutomation(index, id, input, ignoredPaths, protectedRoots) {
  const value = input?.defoldDestination
  let target = value === undefined ? undefined : null
  if (value !== undefined && value !== '') {
    target = await exportDestination(value, [...protectedRoots, ...ignoredPaths,
      ...index.libraries().map(library => library.root), ...index.packageStorage.paths()]).catch(() => {
      throw automationError('defold-destination', 'Выберите существующую локальную папку вне каталогов приложения и библиотек.')
    })
    await verifyDefoldDestination(target)
  }
  const profile = await snapshotDefoldProfile(index.projects, input?.defoldProfileProject)
  return index.automations.save(id, input, ignoredPaths, Date.now(), target, profile)
}
