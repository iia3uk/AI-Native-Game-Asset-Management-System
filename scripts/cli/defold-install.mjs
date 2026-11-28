import { resolve } from 'node:path'
import { installDefoldHandoff } from '../../core/engines/defold/editor/install.mjs'
import { cliExportRoots } from './package-export.mjs'

export async function installLocalDefoldHandoff(paths, folder, project, options) {
  return installDefoldHandoff(folder, project ?? resolve('game.project'), {
    ...options, protectedRoots: await cliExportRoots(paths), signal: AbortSignal.timeout(300_000),
  })
}
