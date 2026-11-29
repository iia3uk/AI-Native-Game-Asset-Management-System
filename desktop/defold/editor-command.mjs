import { spawn } from 'node:child_process'
import { dirname, isAbsolute } from 'node:path'
import { dataPaths } from '../../core/config/data-paths.mjs'
import { assetGroup } from '../../core/catalog/relations/asset-group.mjs'
import { installLocalDefoldHandoff, installLocalIndexedDefoldAsset, installLocalIndexedDefoldCollection,
  withEditorCatalog } from '../../scripts/cli/defold-install.mjs'

const assetId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/
const planKey = /^[a-f\d]{64}$/
const absolute = value => typeof value === 'string' && value.length <= 4096 && !/[\x00-\x1f]/.test(value) && isAbsolute(value)
const importFields = {
  import: ['folder', 'asset'],
  'import-asset': ['asset'],
  'import-collection': ['projectId', 'collectionId'],
}
const commonFields = ['project', 'key', 'editorVersion', 'editorSha1']
const isId = value => typeof value === 'string' && assetId.test(value)

function importOptions(value, operation) {
  let input
  try { input = JSON.parse(value) } catch { throw new Error('Invalid Defold import request.') }
  const allowed = [...commonFields, ...importFields[operation]]
  if (!input || Array.isArray(input) || typeof input !== 'object' ||
      Object.keys(input).some(key => !allowed.includes(key)) ||
      !absolute(input.project) ||
      (operation === 'import' && (!absolute(input.folder) || input.asset !== undefined && !isId(input.asset))) ||
      (operation === 'import-asset' && !isId(input.asset)) ||
      (operation === 'import-collection' && (!isId(input.projectId) || !isId(input.collectionId))) ||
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
  return withEditorCatalog(paths, async index => {
    if (operation === 'search') return index.search({ q: value, mode: 'smart', limit: 10 })
    if (operation === 'collections') return index.projects.defoldCollections({ offset: Number(value) })
    const group = await assetGroup(index, value, { importDirectory: paths.imports })
    if (!group) throw new Error('The indexed asset is unavailable. Refresh the library and search again.')
    return group
  })
}

export async function runDefoldEditorCommand([operation, encoded, ...rest], { executable, launchArgs }) {
  const invalid = () => new Error('Invalid Asset Viewer editor command.')
  if (operation === 'open' && encoded === undefined && !rest.length) return openLibrary(executable, launchArgs)
  if (rest.length || typeof encoded !== 'string' || encoded.length > 24_000) throw invalid()
  let value
  try { value = decodeURIComponent(encoded) } catch { throw invalid() }
  const paths = dataPaths()
  if (operation === 'import') {
    const { folder, project, ...options } = importOptions(value, operation)
    return installLocalDefoldHandoff(paths, folder, project, options)
  }
  if (operation === 'import-asset') {
    const { project, asset, ...options } = importOptions(value, operation)
    return installLocalIndexedDefoldAsset(paths, asset, project, options)
  }
  if (operation === 'import-collection') {
    const { projectId, collectionId, project, ...options } = importOptions(value, operation)
    return installLocalIndexedDefoldCollection(paths, projectId, collectionId, project, options)
  }
  if ((operation === 'search' && value.length <= 300) || (operation === 'related' && isId(value)) ||
      (operation === 'collections' && /^\d{1,9}$/.test(value))) {
    return catalogCommand(paths, operation, value)
  }
  throw invalid()
}
