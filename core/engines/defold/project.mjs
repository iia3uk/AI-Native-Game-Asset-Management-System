import { createHash } from 'node:crypto'
import { opendir } from 'node:fs/promises'
import { basename, dirname, extname, join, relative } from 'node:path'
import { checkedPath, folderPath, portablePath, readBoundedText } from '../../files/asset-files.mjs'
import { IndexInputError } from '../../index/index-errors.mjs'
import { absolutePath } from '../discovery-files.mjs'
import { defoldConfig } from './config.mjs'

const native = new Set(['model', 'animationset', 'go', 'collection', 'atlas', 'sprite', 'tilesource', 'tilemap',
  'sound', 'collisionobject', 'convexshape', 'material', 'texture_profiles', 'mesh', 'font', 'gui', 'particlefx', 'camera'])
const media = new Set(['glb', 'gltf', 'bin', 'png', 'jpg', 'jpeg', 'wav', 'ogg'])
const ignored = new Set(['.git', '.internal', '.editor_settings', 'build', 'node_modules'])
const maxEntries = 30_000

export function defoldProjectFile(value) {
  const path = typeof value === 'string' && value.length <= 2048 ? absolutePath(value.trim()) : null
  if (!path || basename(path) !== 'game.project') {
    throw new IndexInputError('Укажите полный путь к файлу game.project.', { code: 'defold-project-path' })
  }
  return path
}

export async function readDefoldProject(input, { signal, scanResources = true } = {}) {
  const path = defoldProjectFile(input)
  const root = await folderPath(dirname(path)).catch(() => null)
  const fail = () => new IndexInputError('Не удалось прочитать выбранный game.project.', { code: 'defold-project-unreadable' })
  if (!root) throw fail()
  const config = await readBoundedText(root, 'game.project', 256 * 1024).catch(() => null)
  if (config === null) throw fail()
  const file = join(root, 'game.project')
  const settings = defoldConfig(config)
  const physics = settings.get('physics.type') === '3D' ? '3D' : '2D'
  if (!scanResources) return { file, physics, settingsSha256: createHash('sha256').update(config).digest('hex') }
  const resources = []
  const counts = {}
  const stack = [root]
  let visited = 0
  scan: while (stack.length) {
    signal?.throwIfAborted()
    const path = stack.pop()
    if (!await checkedPath(root, path)) continue
    const directory = await opendir(path).catch(error => {
      if (['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(error.code)) return null
      throw error
    })
    if (!directory) continue
    for await (const entry of directory) {
      if (++visited > maxEntries) break scan
      signal?.throwIfAborted()
      const target = join(path, entry.name)
      if (entry.isDirectory() && !ignored.has(entry.name.toLowerCase())) stack.push(target)
      if (!entry.isFile()) continue
      const extension = extname(entry.name).slice(1).toLowerCase()
      if (!native.has(extension) && !media.has(extension)) continue
      counts[extension] = (counts[extension] ?? 0) + 1
      resources.push({ path: portablePath(relative(root, target)), extension, kind: native.has(extension) ? 'native' : 'media' })
    }
  }
  resources.sort((a, b) => a.path.localeCompare(b.path, 'en'))
  const first = name => settings.get(name)?.slice(0, 1024) || null
  return { file, title: first('project.title'), physics,
    bootstrap: first('bootstrap.main_collection'), counts, resources, truncated: visited > maxEntries }
}
