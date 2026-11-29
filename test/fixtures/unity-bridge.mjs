import { execFile } from 'node:child_process'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)

export async function createNativeFixture(root, editor) {
  const project = join(root, 'FixtureProject')
  for (const folder of ['Assets/Editor', 'Packages', 'ProjectSettings']) {
    await mkdir(join(project, folder), { recursive: true })
  }
  const script = fileURLToPath(new URL('./unity-bridge-fixture.cs', import.meta.url))
  const log = join(root, 'fixture-editor.log')
  await Promise.all([
    copyFile(script, join(project, 'Assets', 'Editor', 'UnityBridgeFixture.cs')),
    writeFile(join(project, 'Packages', 'manifest.json'), JSON.stringify({ dependencies: {} })),
    writeFile(join(project, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: ' + editor.version + '\n'),
  ])
  try {
    await run(editor.executable, ['-batchmode', '-nographics', '-quit', '-projectPath', project,
      '-executeMethod', 'UnityBridgeFixture.Create', '-logFile', log], { timeout: 120_000, killSignal: 'SIGKILL', windowsHide: true })
  } catch (error) {
    throw new Error((await readFile(log, 'utf8').catch(() => error.message)).slice(-6000), { cause: error })
  }
  return join(root, 'NativeBridge.unitypackage')
}
