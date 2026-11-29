import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { locateBatchBlender } from '../../core/engines/blender/batch.mjs'
import { locateUnityBridge } from '../../core/engines/unity/bridge/run.mjs'

const run = promisify(execFile)

export async function createUnityModelRemapFixture(root) {
  const [blender, { editor, match }] = await Promise.all([
    locateBatchBlender(), locateUnityBridge(process.env.ASSET_VIEWER_TEST_UNITY_VERSION || '6000.3.10f1'),
  ])
  assert.ok(blender?.executable)
  assert.equal(match, 'exact')
  const project = join(root, 'UnityFixture')
  const folder = join(project, 'Assets', 'Fixture')
  await Promise.all([folder, join(project, 'Assets/Editor'), join(project, 'Packages'), join(project, 'ProjectSettings')]
    .map(path => mkdir(path, { recursive: true })))
  const python = fileURLToPath(new URL('./unity-model-remap.py', import.meta.url))
  const csharp = fileURLToPath(new URL('./unity-model-remap.cs', import.meta.url))
  await Promise.all([
    run(blender.executable, ['--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1',
      '--python', python, '--', join(folder, 'Mapped.fbx')], { windowsHide: true, timeout: 35_000 }),
    copyFile(csharp, join(project, 'Assets/Editor/UnityModelRemapFixture.cs')),
    writeFile(join(project, 'Packages/manifest.json'), '{"dependencies":{}}'),
    writeFile(join(project, 'ProjectSettings/ProjectVersion.txt'), 'm_EditorVersion: ' + editor.version + '\n'),
  ])
  const log = join(root, 'Unity.log')
  await run(editor.executable, ['-batchmode', '-quit', '-nographics', '-projectPath', project,
    '-executeMethod', 'UnityModelRemapFixture.Create', '-logFile', log],
  { cwd: project, windowsHide: true, timeout: 120_000 }).catch(async error => {
    throw new Error((await readFile(log, 'utf8')).slice(-6000), { cause: error })
  })
  return { path: join(root, 'Mapped.unitypackage'), blender: blender.executable,
    color: await readFile(join(folder, 'VerifiedColor.png')) }
}
