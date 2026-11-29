import { resolve } from 'node:path'
import { stat } from 'node:fs/promises'
import { AssetIndex } from '../../core/index/asset-index.mjs'
import { importIndexedDefoldAsset } from '../../core/engines/defold/editor/import-indexed.mjs'
import { importIndexedDefoldCollection } from '../../core/engines/defold/editor/import-collection.mjs'
import { installDefoldHandoff } from '../../core/engines/defold/editor/install.mjs'
import { cliExportRoots } from './package-export.mjs'

export async function installLocalDefoldHandoff(paths, folder, project, options) {
  return installDefoldHandoff(folder, project ?? resolve('game.project'), {
    ...options, protectedRoots: await cliExportRoots(paths), signal: AbortSignal.timeout(300_000),
  })
}

export async function withEditorCatalog(paths, action) {
  const database = await stat(paths.database).catch(error => {
    if (error.code === 'ENOENT') throw new Error('Open Asset Viewer and connect a library first.')
    throw error
  })
  if (!database.isFile()) throw new Error('Asset Viewer index is unavailable.')
  const index = new AssetIndex(paths.database, { readOnly: true })
  try {
    return await action(index)
  } finally {
    await index.close()
  }
}

export async function installLocalIndexedDefoldAsset(paths, asset, project, options) {
  const protectedRoots = await cliExportRoots(paths)
  return withEditorCatalog(paths, index => importIndexedDefoldAsset(index, asset, project ?? resolve('game.project'), {
    ...options, protectedRoots, importDirectory: paths.imports, signal: AbortSignal.timeout(300_000),
  }))
}

export async function installLocalIndexedDefoldCollection(paths, projectId, collectionId, project, options) {
  const protectedRoots = await cliExportRoots(paths)
  return withEditorCatalog(paths, index => importIndexedDefoldCollection(index, projectId, collectionId,
    project ?? resolve('game.project'), {
      ...options, protectedRoots, importDirectory: paths.imports, signal: AbortSignal.timeout(300_000),
    }))
}
