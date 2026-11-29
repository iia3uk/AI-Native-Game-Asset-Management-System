import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { updateController, validWindowsUpdate } from '../desktop/updates/controller.mjs'
import { applicationId, installedForUpdates, nsisGuid } from '../desktop/updates/install-identity.mjs'

const content = 'test setup'
const sha512 = createHash('sha512').update(content).digest('base64')
const file = { url: 'Asset-Viewer-0.1.3-x64-Setup.exe', sha512, size: Buffer.byteLength(content) }
const manifest = { version: '0.1.3', tag: 'v0.1.3', files: [file] }

test('updates accept only the versioned Windows Setup in a newer release', () => {
  assert.deepEqual(validWindowsUpdate(manifest, '0.1.2'), { version: '0.1.3', size: file.size, digest: sha512 })
  assert.equal(validWindowsUpdate(manifest, '0.2.0'), null)
  assert.equal(validWindowsUpdate(manifest, '0.1.3'), null)
  for (const update of [
    { ...manifest, tag: 'v0.1.4' },
    { ...manifest, packages: {} },
    { ...manifest, files: [{ ...file, url: 'https://example.com/setup.exe' }] },
    { ...manifest, files: [{ ...file, url: '../' + file.url }] },
    { ...manifest, files: [{ ...file, size: -1 }] },
    { ...manifest, files: [{ ...file, sha512: 'invalid' }] },
  ]) assert.equal(validWindowsUpdate(update, '0.1.2'), null)
})

test('the updater waits for both confirmations and rechecks the downloaded bytes before installing', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'asset-viewer-update-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const path = join(dir, 'setup.exe')
  const calls = []
  const approvals = [false, true, false, true, true, true]
  const check = updateController({
    version: '0.1.2',
    updater: {
      checkForUpdates: async () => ({ isUpdateAvailable: true, updateInfo: manifest }),
      downloadUpdate: async () => {
        calls.push('download')
        await writeFile(path, content)
        return [path]
      },
    },
    confirm: async kind => {
      calls.push('ask ' + kind)
      return approvals.shift()
    },
    install: async () => { calls.push('install') },
    reportError: () => { calls.push('mismatch') },
  })
  assert.equal(await check('ru'), 'later')
  assert.deepEqual(calls, ['ask download'])
  assert.equal(await check('ru'), 'ready')
  await writeFile(path, 'x'.repeat(file.size))
  assert.equal(await check('ru'), 'failed')
  assert.equal(await check('ru'), 'installing')
  assert.deepEqual(calls, ['ask download', 'ask download', 'download', 'ask install',
    'ask install', 'mismatch', 'ask download', 'download', 'ask install', 'install'])
})

test('only the registered Windows installation enables the updater', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'asset-viewer-installed-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const executable = join(dir, 'Asset Viewer.exe')
  const uninstaller = join(dir, 'Uninstall Asset Viewer.exe')
  await Promise.all([writeFile(executable, ''), writeFile(uninstaller, '')])
  const guid = nsisGuid(applicationId)
  const windows = { platform: 'win32', packaged: true, executable, env: {}, product: 'Asset Viewer', guid }
  const registry = async (_, key) => {
    assert.equal(key, 'HKCU\\Software\\' + guid)
    return [{ name: 'InstallLocation', path: dir }]
  }
  assert.equal(await installedForUpdates(windows, registry), true)
  assert.equal(await installedForUpdates({ ...windows, packaged: false }, registry), false)
  assert.equal(await installedForUpdates({ ...windows, env: { PORTABLE_EXECUTABLE_FILE: 'Portable.exe' } }, registry), false)
  assert.equal(await installedForUpdates({ ...windows, executable: uninstaller }, registry), false)
  assert.equal(await installedForUpdates(windows, async () => []), false)
})
