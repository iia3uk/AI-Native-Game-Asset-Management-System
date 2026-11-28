import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, link, mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { originalArchiveContext } from '../core/packages/archive/source.mjs'
import { publishOriginalArchive } from '../core/packages/archive/publish.mjs'
import { verifyOriginalArchive } from '../core/packages/archive/verify.mjs'
import { ioStoreFingerprint } from '../core/packages/unreal/iostore/source.mjs'
import { unitySourceFingerprint } from '../core/packages/unity/bundle/fingerprint.mjs'
import { writeUnityFixture } from './fixtures/unitypackage.mjs'
import { writeIoStoreFixture } from './fixtures/unreal-iostore.mjs'
import { testDirectory } from './server-fixture.mjs'

const cli = fileURLToPath(new URL('../scripts/asset-viewer.mjs', import.meta.url))
const run = promisify(execFile)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const signal = () => AbortSignal.timeout(30_000)

async function digestFile(path) {
  const bytes = await readFile(path)
  return { name: basename(path), size: bytes.length, sha256: digest(bytes) }
}

async function folders(t) {
  const root = await testDirectory(t)
  const incoming = join(root, 'incoming')
  const archives = join(root, 'archives')
  await Promise.all([mkdir(incoming), mkdir(archives)])
  return { root, incoming, archives }
}

async function unityPackageContext(root, source) {
  const data = join(root, 'data')
  const { stdout } = await run(process.execPath, [cli, 'package-import', source, '--json'],
    { env: { ...process.env, ASSET_VIEWER_DATA_DIR: data }, windowsHide: true })
  const { job } = JSON.parse(stdout)
  assert.equal(job.status, 'completed')
  return originalArchiveContext(join(data, 'imports'), job, source)
}

async function recordedContext(root, format, source, metadata) {
  const imports = join(root, 'imports')
  const output = join(imports, 'recorded-import')
  await mkdir(output, { recursive: true })
  await writeFile(join(output, 'manifest.json'), JSON.stringify({ source: metadata, assets: [], entries: [] }))
  const job = { type: 'package-import', sourceKey: metadata.sha256, status: 'completed',
    result: { directory: output, report: { packageFormat: format } } }
  return originalArchiveContext(imports, job, source)
}

test('archive saves the original Unity package and rechecks it even after the source is unavailable', async t => {
  const { root, incoming, archives } = await folders(t)
  const source = await writeUnityFixture(join(incoming, 'Trees.unitypackage'))
  const initial = await readFile(source)
  const context = await unityPackageContext(root, source)
  const saved = await publishOriginalArchive(context, archives, [], signal())
  assert.deepEqual([saved.files, saved.bytes], [1, initial.length])
  assert.deepEqual(await readFile(source), initial)
  const archive = join(saved.directory, 'Source', basename(source))
  assert.deepEqual(await readFile(archive), initial)
  await rename(source, join(root, 'available-elsewhere.unitypackage'))
  assert.deepEqual(await verifyOriginalArchive(context, saved.directory, signal()), saved)

  const damaged = Buffer.from(initial)
  damaged[0] ^= 1
  await writeFile(archive, damaged)
  await assert.rejects(verifyOriginalArchive(context, saved.directory, signal()), /изменился/)
})

test('archive rejects protected destinations, changed sources and forged receipts', async t => {
  const { root, incoming, archives } = await folders(t)
  const source = await writeUnityFixture(join(incoming, 'Trees.unitypackage'))
  const context = await unityPackageContext(root, source)
  await assert.rejects(publishOriginalArchive(context, incoming, [], signal()), /вне подключённых/)
  await assert.rejects(publishOriginalArchive(context, archives, [archives], signal()), /вне подключённых/)
  const project = join(root, 'Unreal project')
  await mkdir(project)
  await writeFile(join(project, 'Game.uproject'), '{}')
  await assert.rejects(publishOriginalArchive(context, project, [], signal()), /вне игрового проекта/)

  const initial = await readFile(source)
  await writeFile(source, Buffer.alloc(initial.length))
  await assert.rejects(publishOriginalArchive(context, archives, [], signal()), /изменился/)
  assert.deepEqual(await readdir(archives), [])
  await writeFile(source, initial)
  const saved = await publishOriginalArchive(context, archives, [], signal())
  const copy = join(saved.directory, 'Source', 'Trees.unitypackage')
  const separate = join(root, 'separate.unitypackage')
  await rename(copy, separate)
  await link(source, copy)
  await assert.rejects(verifyOriginalArchive(context, saved.directory, signal()), /изменился/)
  await unlink(copy)
  await rename(separate, copy)
  const receipt = join(saved.directory, 'archive.json')
  const data = JSON.parse(await readFile(receipt, 'utf8'))
  data.files[0].name = '../Trees.unitypackage'
  await writeFile(receipt, JSON.stringify(data))
  await assert.rejects(verifyOriginalArchive(context, saved.directory, signal()), /изменился/)
  assert.deepEqual(await readFile(source), initial)
})

test('IoStore archives contain the TOC and every partition even when selected through the last partition', async t => {
  const { root, incoming, archives } = await folders(t)
  const native = await writeIoStoreFixture(incoming, 'Forest')
  assert.equal(native.partitionPaths.length, 2)
  const paths = [native.path, ...native.partitionPaths]
  const files = await Promise.all(paths.map(digestFile))
  const format = 'unreal-iostore'
  const context = await recordedContext(root, format, paths.at(-1), {
    format, name: basename(native.path), files, sha256: ioStoreFingerprint(files),
    size: files.reduce((total, file) => total + file.size, 0),
  })
  const archived = await publishOriginalArchive(context, archives, [], signal())
  assert.equal(archived.files, paths.length)
  const copies = files.map(({ name }) => join(archived.directory, 'Source', name))
  assert.deepEqual(await Promise.all(copies.map(digestFile)), files)
  assert.deepEqual(await Promise.all(paths.map(digestFile)), files)

  await rename(copies.at(-1), join(root, 'missing-partition.ucas'))
  await assert.rejects(verifyOriginalArchive(context, archived.directory, signal()), /изменился/)
})

test('a UnityFS archive preserves recorded bundle companions and their native descriptors', async t => {
  const { root, incoming, archives } = await folders(t)
  const source = join(incoming, 'main.bundle')
  const companion = join(incoming, 'texture.bundle')
  const signature = Buffer.from('UnityFS\0')
  await Promise.all([
    writeFile(source, Buffer.concat([signature, Buffer.alloc(64, 1)])),
    writeFile(companion, Buffer.concat([signature, Buffer.alloc(64, 2)])),
    writeFile(source + '.manifest', 'ManifestFileVersion: 0\nDependencies:\n- texture.bundle\n'),
    writeFile(companion + '.manifest', 'ManifestFileVersion: 0\nDependencies:\n'),
  ])
  const primary = await digestFile(source)
  const child = await digestFile(companion)
  const context = await recordedContext(root, 'unityfs', source, {
    name: primary.name, size: primary.size, ...unitySourceFingerprint(primary.name, primary.sha256,
      [{ name: child.name, role: 'bundle', size: child.size, sha256: child.sha256 }]),
  })
  const saved = await publishOriginalArchive(context, archives, [], signal())
  assert.equal(saved.files, 4)
  assert.deepEqual(await verifyOriginalArchive(context, saved.directory, signal()), saved)
  await writeFile(source + '.manifest', 'ManifestFileVersion: 0\nDependencies:\n- missing.bundle\n- texture.bundle\n')
  const partial = await publishOriginalArchive(context, archives, [], signal())
  assert.deepEqual(partial.missing, ['missing.bundle'])
  assert.deepEqual(await verifyOriginalArchive(context, partial.directory, signal()), partial)
  await copyFile(companion, join(incoming, 'missing.bundle'))
  await assert.rejects(publishOriginalArchive(context, archives, [], signal()), /изменился/)
})
