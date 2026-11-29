import { extname } from 'node:path'
import { dataPaths } from '../../config/data-paths.mjs'
import { IndexInputError } from '../../index/index-errors.mjs'
import { absolutePath } from '../discovery-files.mjs'
import { inspectBob } from './bob.mjs'
import { assertBobTarget, defoldVersion, matchesDefoldBuild } from './build-target.mjs'
import { readEditorBuilders } from './builder-preferences.mjs'
import { editorBobInstallation } from './editor-builder.mjs'

function candidates(text) {
  if (!text) return new Map()
  const invalid = () => new IndexInputError('ASSET_VIEWER_DEFOLD_BOBS должен содержать JSON с версиями и абсолютными путями к bob.jar.', {
    code: 'defold-bob-config',
  })
  if (text.length > 32_768) throw invalid()
  let data
  try { data = JSON.parse(text) } catch { throw invalid() }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw invalid()
  const entries = Object.entries(data)
  if (entries.length > 16) throw invalid()
  const result = new Map()
  for (const [key, value] of entries) {
    const version = defoldVersion(key)
    const path = absolutePath(value)
    if (!version || !path || extname(path).toLowerCase() !== '.jar' || result.has(version)) throw invalid()
    result.set(version, path)
  }
  return result
}

export async function selectDefoldBob(project, signal, env = process.env) {
  const target = project.defoldTarget
  const versioned = target && candidates(env.ASSET_VIEWER_DEFOLD_BOBS).get(target.version)
  const path = versioned || env.ASSET_VIEWER_DEFOLD_BOB
  if (path) {
    const bob = await inspectBob(path, project.platform, signal)
    assertBobTarget(target, bob.stamp)
    return bob
  }
  for (const executable of await readEditorBuilders(dataPaths(env).config)) {
    signal.throwIfAborted()
    const editor = await editorBobInstallation(executable)
    if (!editor || target && !matchesDefoldBuild(target, editor.build)) continue
    const bob = await inspectBob(editor.jar, project.platform, signal, editor)
    assertBobTarget(editor.build, bob.stamp)
    return bob
  }
  return null
}
