import { execFile } from 'node:child_process'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)

export async function createNativeFixture(root, editor) {
  return createTextFixture(root, editor, 'unity-bridge-fixture.cs', 'UnityBridgeFixture', 'NativeBridge.unitypackage')
}

export async function createNestedPrefabFixture(root, editor) {
  return createTextFixture(root, editor, 'unity-nested-prefab.cs', 'UnityNestedPrefabFixture', 'Nested.unitypackage')
}

export async function createSkinnedPrefabFixture(root, editor) {
  return createTextFixture(root, editor, 'unity-skinned-prefab.cs', 'UnitySkinnedPrefabFixture', 'Skinned.unitypackage')
}

async function createTextFixture(root, editor, source, fixture, output) {
  const project = join(root, 'FixtureProject')
  for (const folder of ['Assets/Editor', 'Packages', 'ProjectSettings']) {
    await mkdir(join(project, folder), { recursive: true })
  }
  const script = fileURLToPath(new URL('./' + source, import.meta.url))
  const log = join(root, 'fixture-editor.log')
  await Promise.all([
    copyFile(script, join(project, 'Assets', 'Editor', fixture + '.cs')),
    writeFile(join(project, 'Packages', 'manifest.json'), JSON.stringify({ dependencies: {} })),
    writeFile(join(project, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: ' + editor.version + '\n'),
  ])
  try {
    await run(editor.executable, ['-batchmode', '-nographics', '-quit', '-projectPath', project,
      '-executeMethod', fixture + '.Create', '-logFile', log], { timeout: 120_000, killSignal: 'SIGKILL', windowsHide: true })
  } catch (error) {
    throw new Error((await readFile(log, 'utf8').catch(() => error.message)).slice(-6000), { cause: error })
  }
  return join(root, output)
}
