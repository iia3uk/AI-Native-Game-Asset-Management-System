import { basename, dirname, isAbsolute, join } from 'node:path'
import { lstat } from 'node:fs/promises'
import { declaredBundleDependencies } from '../../engines/unity/bundle/source-dependencies.mjs'
import { fileInfo, pathKey, readBoundedText } from '../../files/asset-files.mjs'
import { IndexConflictError, IndexInputError } from '../../index/index-errors.mjs'
import { readPackageResult } from '../manifest-page.mjs'
import { packageHashPattern, validPackageSegment } from '../source.mjs'
import { unitySourceFingerprint } from '../unity/bundle/fingerprint.mjs'
import { readBundleSource } from '../unity/bundle/source.mjs'
import { ioStoreFingerprint, ioStoreSource } from '../unreal/iostore/source.mjs'
import { isOriginalArchiveFormat } from './formats.mjs'

const roles = new Set(['bundle', 'texture', 'audio'])
const sizeLimit = 8 * 1024 ** 3
export const archiveMetadataLimit = 256 * 1024
export const changedArchiveSource = () => new IndexConflictError('Исходник или архив изменился. Проверьте файлы и повторите операцию.')

export const archiveNameKey = name => name.normalize('NFC').toLowerCase()
export const validArchiveName = name => typeof name === 'string' && !name.includes('/') && validPackageSegment(name, 255)
export const validArchiveFile = file => validArchiveName(file?.name) && Number.isSafeInteger(file.size) &&
  file.size > 0 && file.size <= sizeLimit && typeof file.sha256 === 'string' && packageHashPattern.test(file.sha256)
export const matchesArchiveFile = (a, b) => a?.name === b.name && a.size === b.size && a.sha256 === b.sha256

export async function originalArchiveContext(imports, job, source) {
  if (typeof source !== 'string' || !isAbsolute(source)) throw changedArchiveSource()
  const result = await readPackageResult(imports, job)
  if (!result) throw new IndexInputError('Отчёт об импорте недоступен.')
  const recorded = result.manifest.data.source
  const format = job.result.report?.packageFormat ?? recorded.format
  if (!isOriginalArchiveFormat(format)) throw new IndexInputError('Для этого источника используйте экспорт файлов из отчёта импорта.')
  if (recorded.format && recorded.format !== format) throw changedArchiveSource()
  const name = format === 'unreal-iostore' ? recorded.name : basename(source)
  const sha256 = job.sourceKey
  if (!validArchiveName(name) || !Number.isSafeInteger(recorded.size) || recorded.size <= 0 || recorded.size > sizeLimit) {
    throw changedArchiveSource()
  }
  let files
  if (format === 'unreal-iostore') {
    files = recorded.files
    if (!Array.isArray(files) || files.length < 2 || files.length > 9 || !/\.utoc$/i.test(name) ||
        files[0]?.name !== name || !files.every(validArchiveFile) ||
        !files.slice(1).every(({ name: part }, i) => part === name.slice(0, -5) + (i ? '_s' + i : '') + '.ucas') ||
        !files.some(file => pathKey(file.name) === pathKey(basename(source))) ||
        files.reduce((total, file) => total + file.size, 0) !== recorded.size || ioStoreFingerprint(files) !== sha256) {
      throw changedArchiveSource()
    }
  } else {
    const binary = format === 'unityfs' || format === 'unity-serialized'
    const resources = recorded.resources ?? []
    if (!Array.isArray(resources) || resources.length > (format === 'unityfs' ? 8 : binary ? 3 : 0) ||
        !resources.every(file => validArchiveFile(file) && roles.has(file.role) && (file.role === 'bundle') === (format === 'unityfs')) ||
        (binary && recorded.name !== name)) throw changedArchiveSource()
    const contents = resources.length ? recorded.contentsSha256 : sha256
    files = [{ name, size: recorded.size, sha256: contents }, ...resources]
    if (!files.every(validArchiveFile) || unitySourceFingerprint(name, contents,
      resources.map(({ name, role, size, sha256 }) => ({ name, role, size, sha256 }))).sha256 !== sha256) throw changedArchiveSource()
  }
  if (new Set(files.map(file => archiveNameKey(file.name))).size !== files.length) throw changedArchiveSource()
  return { identity: { format, name, sha256 }, files: files.map(({ name, size, sha256 }) => ({ name, size, sha256 })),
    source, sourceRoot: dirname(source), importRoot: result.root }
}

export async function verifyArchiveLayout(context, root, entry, signal) {
  const { identity, files } = context
  const source = { root, path: entry, name: basename(entry) }
  if (identity.format === 'unreal-iostore') {
    const dataset = await ioStoreSource(source, signal)
    if (!sameOrderedNames(dataset.files)) throw changedArchiveSource()
  }
  if (identity.format === 'unityfs' || identity.format === 'unity-serialized') {
    const dataset = await readBundleSource(source, identity.format === 'unity-serialized', signal)
    if (!dataset.resources || !sameOrderedNames([{ name: source.name }, ...dataset.resources])) throw changedArchiveSource()
  }
  function sameOrderedNames(items) {
    return items?.length === files.length && items.every(({ name }, i) => name === files[i].name)
  }
}

export async function unityArchiveMetadata(context, root, signal) {
  const metadata = []
  const missing = new Set()
  if (context.identity.format !== 'unityfs') return { metadata, missing }
  const known = new Set(context.files.map(file => archiveNameKey(file.name)))
  for (const { name } of context.files) {
    signal.throwIfAborted()
    const filename = name + '.manifest'
    if (!await lstat(join(root, filename)).catch(error => {
      if (error.code === 'ENOENT') return null
      throw error
    })) continue
    const file = validArchiveName(filename) && await fileInfo(root, filename)
    if (!file || !file.info.size || file.info.size > archiveMetadataLimit) throw changedArchiveSource()
    const document = await readBoundedText(root, filename, archiveMetadataLimit)
    if (!document?.replace(/^\uFEFF/, '').startsWith('ManifestFileVersion: 0')) throw changedArchiveSource()
    for (const dependency of declaredBundleDependencies(document)) {
      if (!known.has(archiveNameKey(dependency))) missing.add(dependency)
    }
    metadata.push({ name: filename, file })
  }
  return { metadata, missing }
}
