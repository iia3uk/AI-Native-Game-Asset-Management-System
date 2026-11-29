import { execFile } from 'node:child_process'
import { mkdtemp, rm, statfs, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { fileInfo, readBoundedText } from '../../files/asset-files.mjs'
import { readVerifiedFile } from '../../files/read-verified.mjs'
import { encodeGlb } from '../../conversion/glb.mjs'
import { absolutePath } from '../discovery-files.mjs'

const exec = promisify(execFile)
const MiB = 1024 ** 2
const root = fileURLToPath(new URL('../../../', import.meta.url))
const nativeRoot = basename(root) === 'app.asar' ? join(root, '..', 'app.asar.unpacked') : root
const script = join(nativeRoot, 'core', 'engines', 'substance-painter', 'export-mesh.ps1')

export async function locatePainterMeshTools(env = process.env) {
  if (process.platform !== 'win32' || !absolutePath(env.ProgramFiles) || !absolutePath(env.SystemRoot)) return null
  const painter = 'Adobe/Adobe Substance 3D Painter/'
  const [library, app, powershell] = await Promise.all([
    fileInfo(env.ProgramFiles, painter + 'Assimp.dll'),
    fileInfo(env.ProgramFiles, painter + 'Adobe Substance 3D Painter.exe'),
    fileInfo(env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
  ])
  return library && app && powershell ? { library: library.path, powershell: powershell.path } : null
}

export async function convertPainterMesh(tools, mesh, signal) {
  const space = await statfs(tmpdir())
  if (space.bavail * space.bsize < 384 * MiB) return null
  const directory = await mkdtemp(join(tmpdir(), 'asset-viewer-painter-'))
  try {
    const input = join(directory, 'source.assbin')
    await writeFile(input, mesh, { flag: 'wx', signal })
    await exec(tools.powershell, ['-NoProfile', '-NonInteractive', '-File', script,
      '-Assimp', tools.library, '-InputFile', input, '-OutputFile', 'scene.gltf'],
    { signal, cwd: directory, windowsHide: true, timeout: 15_000, maxBuffer: 256 * 1024 })
    const raw = await readBoundedText(directory, 'scene.gltf', 8 * MiB)
    const document = raw && JSON.parse(raw)
    const binary = await fileInfo(directory, 'scene.bin')
    if (document?.asset?.version !== '2.0' || !document.meshes?.length || document.buffers?.length !== 1 ||
        document.buffers[0]?.uri !== 'scene.bin' || !binary?.info.size || document.buffers[0].byteLength !== binary.info.size ||
        binary.info.size > 128 * MiB || document.images?.length || document.extensionsRequired?.length) return null
    const { prefix } = await readVerifiedFile(directory, binary, { capture: binary.info.size, signal,
      changed: () => new Error('Painter preview data changed during export') })
    const padding = (4 - prefix.length % 4) % 4
    delete document.buffers[0].uri
    return encodeGlb(document, [prefix, Buffer.alloc(padding)], prefix.length + padding)
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 3 })
  }
}
