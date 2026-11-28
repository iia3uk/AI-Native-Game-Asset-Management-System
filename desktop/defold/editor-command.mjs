import { spawn } from 'node:child_process'
import { stat } from 'node:fs/promises'
import { dirname, isAbsolute } from 'node:path'
import { dataPaths } from '../../core/config/data-paths.mjs'
import { AssetIndex } from '../../core/index/asset-index.mjs'
import { assetGroup } from '../../core/catalog/relations/asset-group.mjs'
import { installLocalDefoldHandoff } from '../../scripts/cli/defold-install.mjs'

const assetId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/
const planKey = /^[a-f\d]{64}$/
const absolute = value => typeof value === 'string' && value.length <= 4096 && !/[\x00-\x1f]/.test(value) && isAbsolute(value)
const validOptions = new Set(['folder', 'project', 'asset', 'key', 'editorVersion', 'editorSha1'])

function importOptions(value) {
  let input
  try { input = JSON.parse(value) } catch { throw new Error('Invalid Defold import request.') }
  if (!input || Array.isArray(input) || typeof input !== 'object' ||
      Object.keys(input).some(key => !validOptions.has(key)) ||
      !absolute(input.folder) || !absolute(input.project) ||
      (input.key !== undefined && (typeof input.key !== 'string' || !planKey.test(input.key)))) {
    throw new Error('Invalid Defold import request.')
  }
  return input
}

async function openLibrary(executable, args) {
  const child = spawn(executable, args, { cwd: dirname(executable), detached: true, stdio: 'ignore' })
  await new Promise((resolve, reject) => {
    child.once('spawn', resolve)
    child.once('error', reject)
  })
  child.unref()
  return { opened: true }
}

async function catalogCommand(paths, operation, value) {
  const database = await stat(paths.database).catch(error => {
    if (error.code === 'ENOENT') throw new Error('Open Asset Viewer and connect a library first.')
    throw error
  })
  if (!database.isFile()) throw new Error('Asset Viewer index is unavailable.')
  const index = new AssetIndex(paths.database, { readOnly: true })
  try {
    if (operation === 'search') return index.search({ q: value, mode: 'smart', limit: 10 })
    const group = await assetGroup(index, value, { importDirectory: paths.imports })
    if (!group) throw new Error('The indexed asset is unavailable. Refresh the library and search again.')
    return group
  } finally {
    await index.close()
  }
}

export async function runDefoldEditorCommand([operation, encoded, ...rest], { executable, launchArgs }) {
  const invalid = () => new Error('Invalid Asset Viewer editor command.')
  if (operation === 'open' && encoded === undefined && !rest.length) return openLibrary(executable, launchArgs)
  if (rest.length || typeof encoded !== 'string' || encoded.length > 24_000) throw invalid()
  let value
  try { value = decodeURIComponent(encoded) } catch { throw invalid() }
  const paths = dataPaths()
  if (operation === 'import') {
    const { folder, project, ...options } = importOptions(value)
    return installLocalDefoldHandoff(paths, folder, project, options)
  }
  if ((operation === 'search' && value.length <= 300) || (operation === 'related' && assetId.test(value))) {
    return catalogCommand(paths, operation, value)
  }
  throw invalid()
}
