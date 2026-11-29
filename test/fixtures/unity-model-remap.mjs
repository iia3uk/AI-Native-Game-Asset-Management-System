import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { locateBatchBlender } from '../../core/engines/blender/batch.mjs'
import { locateUnityBridge } from '../../core/engines/unity/bridge/run.mjs'

const run = promisify(execFile)

export async function createUnityModelRemapFixture(root, { prefabs = false } = {}) {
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
  const buildFbx = (name, geometry) => run(blender.executable,
    ['--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1',
      '--python', python, '--', join(folder, name), geometry], { windowsHide: true, timeout: 35_000 })
  await Promise.all([
    buildFbx('Mapped.fbx', prefabs ? 'mapped' : 'single'),
    ...(prefabs ? [buildFbx('Multi.fbx', 'multiple')] : []),
    copyFile(csharp, join(project, 'Assets/Editor/UnityModelRemapFixture.cs')),
    copyFile(fileURLToPath(new URL('./unity-fbx-prefabs.cs', import.meta.url)),
      join(project, 'Assets/Editor/UnityFbxPrefabs.cs')),
    writeFile(join(project, 'Packages/manifest.json'), '{"dependencies":{}}'),
    writeFile(join(project, 'ProjectSettings/ProjectVersion.txt'), 'm_EditorVersion: ' + editor.version + '\n'),
  ])
  const log = join(root, 'Unity.log')
  await run(editor.executable, ['-batchmode', '-quit', '-nographics', '-projectPath', project,
    '-executeMethod', 'UnityModelRemapFixture.Create', '-logFile', log],
  { cwd: project, windowsHide: true, timeout: 120_000 }).catch(async error => {
    throw new Error((await readFile(log, 'utf8')).slice(-6000), { cause: error })
  })
  return { path: join(root, 'Mapped.unitypackage'), blender: blender.executable, unity: editor.version,
    color: await readFile(join(folder, 'VerifiedColor.png')) }
}
