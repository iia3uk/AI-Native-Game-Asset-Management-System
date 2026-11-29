import { execFile } from 'node:child_process'
import { lstat, unlink, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { promisify } from 'node:util'
import { checkedPath, sameFile } from '../../files/asset-files.mjs'
import { IndexConflictError } from '../../index/index-errors.mjs'
import { removeDirectory } from '../../packages/export/directories.mjs'
import { verifyExportDestination } from '../../packages/export/plan.mjs'
import { absolutePath } from '../discovery-files.mjs'
import { defoldPlatform } from './platforms.mjs'
import { defoldSha1, defoldVersion } from './build-target.mjs'

export const baseProfile = 'defold-base-color-v1'
export const pbrProfile = 'defold-gltf-pbr-v1'

const run = promisify(execFile)
const failure = (code, message, details) => new IndexConflictError('Проверка Bob не прошла. ' + message, {
  code: 'defold-bob-' + code, details,
})

export function bobPlatform(target) {
  if (['ios', 'arm64-ios'].includes(target.trim().toLowerCase())) return 'arm64-ios'
  const profile = defoldPlatform(target)
  if (profile === 'html5') return 'wasm-web'
  if (profile === 'mobile') return 'arm64-android'
  if (process.platform === 'win32') return 'x86_64-win32'
  const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64'
  return arch + (process.platform === 'darwin' ? '-macos' : '-linux')
}

export async function inspectBob(builder, target, signal, editor) {
  const jar = absolutePath(builder)
  const file = jar && await lstat(jar).catch(() => null)
  if (extname(jar ?? '').toLowerCase() !== '.jar' || !file?.isFile()) {
    throw failure('jar', 'Укажите локальный bob.jar в ASSET_VIEWER_DEFOLD_BOB.')
  }
  const platform = bobPlatform(target)
  const java = editor?.java ?? 'java'
  const javaFile = editor && await lstat(java).catch(() => null)
  if (editor && !javaFile?.isFile()) throw failure('java', 'Проверьте Java и bob.jar.')
  const args = editor ? ['-cp', jar, 'com.dynamo.bob.Bob'] : ['-jar', jar]
  const options = { timeout: 15_000, signal, windowsHide: true, maxBuffer: 4 * 1024 ** 2 }
  const { stdout } = await run(java, [...args, '--version'], options).catch(error => {
    signal.throwIfAborted()
    if (error.killed) throw failure('unresponsive', 'Сборщик не ответил.')
    throw failure('java', 'Проверьте Java и bob.jar.')
  })
  const identity = /bob\.jar version:\s*(\S+)\s+sha1:\s*([a-f0-9]{40})\b/i.exec(stdout)
  const version = defoldVersion(identity?.[1])
  const sha1 = defoldSha1(identity?.[2])
  if (!version || !sha1) throw failure('identity', 'Версия и SHA сборщика не определены.')
  const archiveTool = editor ? editor.archiveTool : 'jar'
  const archive = archiveTool && await run(archiveTool, ['tf', jar], options).catch(() => null)
  signal.throwIfAborted()
  const files = new Set(archive?.stdout.split(/\r?\n/))
  const pbr = ['gltf.material', 'gltf_skinned.material'].every(name => files.has('builtins/materials/' + name))
  return { jar, file, java, javaFile, args, profile: pbr ? pbrProfile : baseProfile,
    stamp: { version, sha1, platform, ...(editor && { source: 'installed-editor' }) } }
}

export async function buildDefoldHandoff(stage, { collection, physics, textureProfiles }, builder, signal) {
  const { jar, file, java, javaFile, args, stamp } = builder
  for (const [path, original] of [[jar, file], ...(javaFile ? [[java, javaFile]] : [])]) {
    const current = await lstat(path).catch(() => null)
    if (!current?.isFile() || current.ino !== original.ino || current.dev !== original.dev || !sameFile(current, original)) {
      throw failure('jar-changed', 'Сборщик изменился после проверки.')
    }
  }
  const config = join(stage.path, 'game.project')
  const binding = join(stage.path, 'asset-viewer.input_binding')
  const output = join(stage.path, 'asset-viewer-bob-build')
  const base = '[project]\ntitle = Asset Viewer validation\n[bootstrap]\nmain_collection = /' + collection +
    'c\n[input]\ngame_binding = /asset-viewer.input_bindingc\n[physics]\ntype = ' + physics + '\n' +
    (textureProfiles ? '[graphics]\ntexture_profiles = /' + textureProfiles + '\n' : '')
  await verifyExportDestination(stage)
  await writeFile(config, base, { flag: 'wx', signal })
  await writeFile(binding, '', { flag: 'wx', signal })
  try {
    await run(java, [...args, '--root', stage.path, '--output', 'asset-viewer-bob-build',
      '--platform', stamp.platform, '--variant', 'release', ...(textureProfiles ? ['--texture-compression'] : []), 'build'],
    { cwd: stage.path, timeout: 180_000, signal, windowsHide: true, maxBuffer: 2 * 1024 ** 2 })
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof IndexConflictError) throw error
    const output = [error.stderr, error.stdout].filter(Boolean).join('\n').split(/\r?\n/)
    const errors = output.findIndex(line => /^\s*ERROR:/.test(line))
    const at = errors >= 0 ? errors : output.findIndex(line => /SEVERE|Exception|Could not load/.test(line))
    const detail = at < 0 ? '' : output.slice(at, at + 4).map(line => line.trim()).filter(Boolean).join(' ').slice(0, 700)
    if (detail) throw failure('build-output', detail, { output: detail })
    if (error.killed) throw failure('timeout', 'Превышено время сборки.')
    const exit = error.code ?? 'unknown'
    throw failure('exit', 'Сборщик завершился с кодом ' + exit + '.', { exit })
  }
  await verifyExportDestination(stage)
  const build = await lstat(output)
  if (!await checkedPath(stage.path, output) || !build.isDirectory()) throw failure('build-changed', 'Каталог проверки изменился.')
  await removeDirectory(stage, { path: output, dev: build.dev, ino: build.ino })
  if (await lstat(output).catch(() => null)) throw failure('build-busy', 'Каталог проверки остался занят.')
  await unlink(config)
  await unlink(binding)
  return { compatibility: 'bob-build-pass', bob: stamp }
}
