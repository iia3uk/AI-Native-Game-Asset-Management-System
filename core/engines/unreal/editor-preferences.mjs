import { randomUUID } from 'node:crypto'
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readBoundedText } from '../../files/asset-files.mjs'
import { absolutePath } from '../discovery-files.mjs'

const filename = 'unreal-editor.json'

function editorPath(value) {
  return typeof value === 'string' && value.length <= 2048 ? absolutePath(value) : null
}

export async function readUnrealEditor(directory) {
  const text = await readBoundedText(directory, filename, 8 * 1024)
  try {
    const value = JSON.parse(text)
    return value?.version === 1 ? editorPath(value.executable) : null
  } catch {
    return null
  }
}

export async function saveUnrealEditor(directory, value) {
  const executable = editorPath(value)
  if (!executable && value !== null) throw new Error('Invalid Unreal Editor path.')
  await mkdir(directory, { recursive: true })
  const pending = join(directory, 'unreal-editor-' + randomUUID() + '.tmp')
  try {
    await writeFile(pending, JSON.stringify({ version: 1, executable }), { flag: 'wx', mode: 0o600 })
    await rename(pending, join(directory, filename))
  } finally {
    await unlink(pending).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
}
