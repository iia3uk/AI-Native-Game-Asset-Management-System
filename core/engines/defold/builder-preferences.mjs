import { randomUUID } from 'node:crypto'
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathKey, readBoundedText } from '../../files/asset-files.mjs'
import { absolutePath } from '../discovery-files.mjs'

const filename = 'defold-editor-builders.json'
const limit = 8

export async function readEditorBuilders(directory) {
  const text = await readBoundedText(directory, filename, 32 * 1024)
  if (!text) return []
  let config
  try { config = JSON.parse(text) } catch { return [] }
  if (config?.version !== 1 || !Array.isArray(config.executables)) return []
  return config.executables.slice(0, limit).map(absolutePath).filter(path => path && path.length <= 2048)
}

export async function saveEditorBuilder(directory, path) {
  if (path !== null && (!absolutePath(path) || path.length > 2048)) throw new Error('Invalid Defold installation path.')
  const executables = path ? [path, ...(await readEditorBuilders(directory)).filter(item => pathKey(item) !== pathKey(path))] : []
  await mkdir(directory, { recursive: true })
  const partial = join(directory, 'defold-editor-builders-' + randomUUID() + '.tmp')
  try {
    await writeFile(partial, JSON.stringify({ version: 1, executables: executables.slice(0, limit) }), { flag: 'wx', mode: 0o600 })
    await rename(partial, join(directory, filename))
  } finally {
    await unlink(partial).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
}
