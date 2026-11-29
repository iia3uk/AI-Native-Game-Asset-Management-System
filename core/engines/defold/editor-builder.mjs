import { basename, delimiter, join } from 'node:path'
import { checkedPath, fileInfo } from '../../files/asset-files.mjs'
import { executable } from '../discovery-files.mjs'
import { defoldSha1 } from './build-target.mjs'
import { readDefoldInstallation } from './discovery.mjs'

export async function editorBobInstallation(path) {
  const editor = await readDefoldInstallation(path)
  if (!editor?.version || !editor.engineSha) return null
  if (basename(editor.executable).toLowerCase() !== (process.platform === 'win32' ? 'defold.exe' : 'defold')) return null
  const { root, settings, version, engineSha } = editor
  const sha = defoldSha1(settings.get('build.editor_sha1'))
  const jdk = /^\$\{bootstrap\.resourcespath\}\/packages\/(jdk-[a-z\d.+_-]{1,80})$/i.exec(settings.get('launcher.jdk') ?? '')
  if (!sha || !jdk || settings.get('launcher.jar') !== '${bootstrap.resourcespath}/packages/defold-${build.editor_sha1}.jar' ||
      settings.get('launcher.java') !== '${launcher.jdk}/bin/java') return null
  const bin = join('packages', jdk[1], 'bin')
  const tool = async name => {
    const path = await checkedPath(root, join(bin, name + (process.platform === 'win32' ? '.exe' : '')))
    return path && executable(path)
  }
  const [archive, java, archiveTool] = await Promise.all([
    fileInfo(root, join('packages', 'defold-' + sha + '.jar')), tool('java'), tool('jar'),
  ])
  if (!archive || !java || archive.path.includes(delimiter)) return null
  return { executable: editor.executable, jar: archive.path, java, archiveTool, build: { version, sha1: engineSha } }
}
