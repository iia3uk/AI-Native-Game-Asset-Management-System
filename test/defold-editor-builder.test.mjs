import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { readEditorBuilders, saveEditorBuilder } from '../core/engines/defold/builder-preferences.mjs'
import { selectDefoldBob } from '../core/engines/defold/builder-selection.mjs'
import { discoverDefold } from '../core/engines/defold/discovery.mjs'
import { editorBobInstallation } from '../core/engines/defold/editor-builder.mjs'
import { testDirectory } from './server-fixture.mjs'

const sha1 = 'd'.repeat(40)
const metadata = '[build]\nversion = 1.14.0\neditor_sha1 = ' + sha1 + '\nengine_sha1 = ' + sha1 + '\n'
const launcher = '[launcher]\njdk = ${bootstrap.resourcespath}/packages/jdk-25.0.4.1+1\n' +
  'java = ${launcher.jdk}/bin/java\njar = ${bootstrap.resourcespath}/packages/defold-${build.editor_sha1}.jar\n'

test('Defold launcher history can locate a portable installation without authorizing its Bob', { skip: process.platform !== 'win32' }, async t => {
  const root = await testDirectory(t)
  const local = join(root, 'local')
  const directory = join(root, 'Game tools', 'Steam copy')
  const exe = join(directory, 'Defold.exe')
  const bin = join(directory, 'packages', 'jdk-25.0.4.1+1', 'bin')
  await Promise.all([mkdir(bin, { recursive: true }), mkdir(join(local, 'Defold'), { recursive: true })])
  await Promise.all([
    writeFile(exe, 'MZ'), writeFile(join(directory, 'config'), metadata + launcher),
    writeFile(join(directory, 'packages', 'defold-' + sha1 + '.jar'), ''), writeFile(join(bin, 'java.exe'), 'MZ'),
    writeFile(join(local, 'Defold', 'installations.json'), JSON.stringify([{ launcherPath: exe },
      { launcherPath: 'Defold.exe' }, { launcherPath: join(root, 'stale', 'Defold.exe') }, null])),
  ])
  const env = { LOCALAPPDATA: local, ASSET_VIEWER_DATA_DIR: join(root, 'isolated') }
  const project = { platform: 'Desktop', defoldTarget: { version: '1.14.0', sha1 } }
  const signal = new AbortController().signal
  const found = await discoverDefold(env)
  assert.deepEqual(found, [{ executable: exe, source: 'defold-history', version: '1.14.0', engineSha: sha1 }])
  assert.equal(await selectDefoldBob(project, signal, env), null)
  const editor = await editorBobInstallation(exe)
  assert.equal(editor.java, join(bin, 'java.exe'))
  assert.deepEqual(editor.build, project.defoldTarget)
  await saveEditorBuilder(env.ASSET_VIEWER_DATA_DIR, editor.executable)
  assert.equal(await selectDefoldBob({ ...project, defoldTarget: { version: '1.14.1' } }, signal, env), null)
  await writeFile(join(directory, 'config'), metadata + launcher.replace('${launcher.jdk}/bin/java', join(root, 'outside.exe')))
  assert.equal(await editorBobInstallation(exe), null)
  assert.equal(await selectDefoldBob(project, signal, env), null)
})

test('editor builder preferences keep selected paths in approval order and can be cleared', async t => {
  const root = await testDirectory(t)
  const first = join(root, '1', 'Defold.exe')
  const second = join(root, '2', 'Defold.exe')
  await saveEditorBuilder(root, first)
  await saveEditorBuilder(root, second)
  await saveEditorBuilder(root, first)
  assert.deepEqual(await readEditorBuilders(root), [first, second])
  await saveEditorBuilder(root, null)
  assert.deepEqual(await readEditorBuilders(root), [])
})
