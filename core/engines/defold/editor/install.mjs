import { createHash } from 'node:crypto'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { checkedPath, fileInfo, folderPath, inside, readBoundedText } from '../../../files/asset-files.mjs'
import { readVerifiedFile } from '../../../files/read-verified.mjs'
import { IndexConflictError, IndexInputError } from '../../../index/index-errors.mjs'
import { createDirectory, removeDirectory } from '../../../packages/export/directories.mjs'
import { exportDestination, verifyExportDestination, verifyExportSpace } from '../../../packages/export/plan.mjs'
import { packageHashPattern, validPackageSegment } from '../../../packages/source.mjs'
import { readDefoldProject } from '../project.mjs'
import { defoldLayout, writeDefoldResources } from '../resources.mjs'
import { validDefoldTextureEdge } from '../platforms.mjs'
import { pbrProfile } from '../bob.mjs'
import { defoldBuildTarget, defoldSha1, defoldVersion, matchesDefoldBuild, supportsDefoldCollisionMesh } from '../build-target.mjs'
import { validCollisionShapes } from '../collision/shapes.mjs'
import { handoffManifestLimit, handoffManifestName } from '../../../catalog/projects/handoff/manifest.mjs'

const folder = 'assets/asset-viewer'
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/
const sourceFormats = new Set(['glb', 'gltf', 'bin', 'png', 'jpg', 'jpeg', 'wav', 'ogg'])
const primaryFormats = new Set([...sourceFormats].filter(ext => ext !== 'bin'))
const invalid = () => new IndexInputError('Выберите папку Handoff с корректным отчётом Asset Viewer для Defold.')
const stale = () => new IndexConflictError('Экспорт или проект изменился. Проверьте импорт снова.')
const sha = data => createHash('sha256').update(data).digest('hex')
const extension = path => extname(path).slice(1).toLowerCase()
const safe = path => typeof path === 'string' && path.length <= 2048 &&
  path.startsWith(folder + '/') && path.split('/').every(segment => validPackageSegment(segment, 255)) &&
  uuid.test(path.split('/')[2] ?? '') && (sourceFormats.has(extension(path)) || /\.gltf\.source$/i.test(path))

async function prepare(source, projectFile, asset, editorBuild, protectedRoots, signal) {
  if (asset !== undefined && (typeof asset !== 'string' || !uuid.test(asset))) throw invalid()
  const root = await folderPath(source).catch(() => null)
  if (!root) throw invalid()
  const text = await readBoundedText(root, handoffManifestName, handoffManifestLimit)
  let manifest
  try { manifest = JSON.parse(text) } catch { throw invalid() }
  if (manifest?.version !== 1 || manifest.project?.engine !== 'defold' || manifest.folder !== folder ||
      !uuid.test(manifest.collection?.id ?? '') || !Array.isArray(manifest.entries) || manifest.entries.length > 100 ||
      !Array.isArray(manifest.files) || manifest.files.length > 2000) throw invalid()
  const { file, physics, settingsSha256 } = await readDefoldProject(projectFile, { scanResources: false, signal })
  const destination = await exportDestination(dirname(file), [...protectedRoots, root])
  if (inside(destination.path, root)) throw new IndexInputError('Выберите экспорт Defold вне проекта назначения.')
  const ids = new Set()
  const checked = []
  for (const entry of manifest.entries) {
    const { source, entry: path, files, defold, unrealMaterials } = entry ?? {}
    if (!path) continue
    const restored = Array.isArray(unrealMaterials) && unrealMaterials.length > 0
    const ext = safe(path) && extension(restored ? path.replace(/\.source$/i, '') : path)
    if (!safe(path) || !uuid.test(source?.id ?? '') || ids.has(source.id) ||
        typeof source.name !== 'string' || source.name.length > 255 ||
        !primaryFormats.has(source.ext) || ext !== source.ext ||
        !Array.isArray(files) || files.length > 400 || !files.includes(path) || files.some(path => !safe(path)) ||
        (defold?.shapes !== undefined && (defold.box || !['glb', 'gltf'].includes(ext) ||
          manifest.native?.physics !== '3D' || !validCollisionShapes(defold.shapes))) ||
        (unrealMaterials !== undefined && (source.ext !== 'gltf' || !Array.isArray(unrealMaterials) ||
          unrealMaterials.length > 128 || unrealMaterials.some(item => !item || !files.includes(item.baseColor) ||
            (item.normal && !files.includes(item.normal)))))) throw invalid()
    ids.add(source.id)
    checked.push({ source: { id: source.id, name: source.name, ext: source.ext }, entry: path, files, defold, unrealMaterials })
  }
  const entries = asset ? checked.filter(entry => entry.source.id === asset) : checked
  if (!entries.length) throw invalid()
  if (entries.some(entry => entry.defold?.box || entry.defold?.shapes) && physics !== (manifest.native?.physics ?? '2D')) {
    throw new IndexInputError('Тип физики проекта отличается от экспорта с коллизиями.')
  }
  if (editorBuild && !supportsDefoldCollisionMesh(editorBuild.version) &&
      entries.some(entry => entry.defold?.shapes?.some(shape => shape.type === 'mesh'))) {
    throw new IndexInputError('Треугольные коллизии требуют Defold 1.13.2 или новее.', { code: 'collision-needs-defold-mesh' })
  }
  const requested = new Set(entries.flatMap(entry => entry.files))
  const spellings = new Map()
  const files = []
  let size = 0
  for (const row of manifest.files) {
    signal.throwIfAborted()
    const { path, sha256, size: bytes } = row ?? {}
    if (!safe(path) || !packageHashPattern.test(sha256 ?? '') || !Number.isSafeInteger(bytes) || bytes < 0) throw invalid()
    let prefix = ''
    for (const segment of path.split('/')) {
      prefix = prefix ? prefix + '/' + segment : segment
      const key = prefix.normalize('NFC').toLowerCase()
      const prior = spellings.get(key)
      if (prior && prior !== prefix) throw invalid()
      spellings.set(key, prefix)
    }
    if (!requested.delete(path)) continue
    const input = await fileInfo(root, path)
    if (!input || input.info.size !== bytes) throw stale()
    files.push({ path, sha256, input })
    size += bytes
    if (size > 8 * 1024 ** 3) throw invalid()
  }
  if (requested.size) throw invalid()
  await verifyExportSpace(destination.path, size)
  const native = { ...defoldLayout(folder, manifest.collection.id), physics }
  if (['desktop', 'mobile', 'html5'].includes(manifest.native?.texturePreset)) {
    native.texturePreset = manifest.native.texturePreset
    if (manifest.native.textureMaxEdge !== undefined) {
      if (!validDefoldTextureEdge(manifest.native.textureMaxEdge)) throw invalid()
      native.textureMaxEdge = manifest.native.textureMaxEdge
    }
    native.textureProfiles = folder + '/asset-viewer.texture_profiles'
  }
  const publishedBob = manifest.native?.compatibility === 'bob-build-pass' ? manifest.native.bob : null
  const version = defoldVersion(publishedBob?.version)
  const sha1 = defoldSha1(publishedBob?.sha1)
  const testedBuild = version && sha1 ? { version, sha1 } : null
  const matched = editorBuild?.sha1 && matchesDefoldBuild(editorBuild, testedBuild)
  const editorCompatibility = matched ? 'same-engine-build' : 'unverified-engine-build'
  if (matched && manifest.native.profile === pbrProfile) native.profile = pbrProfile
  const key = sha(JSON.stringify([sha(text), root, destination, settingsSha256, physics, asset, native.profile, editorBuild]))
  const plan = { key, targetProject: file, profile: native.profile, editorCompatibility, editorBuild, testedBuild,
    assets: entries.map(entry => entry.source), files: files.length, bytes: size }
  return { plan, root, destination, files, entries, native }
}

export async function installDefoldHandoff(source, project, {
  asset, key, editorVersion, editorSha1, protectedRoots, signal, beforePublish,
}) {
  const editorBuild = editorVersion === undefined && editorSha1 === undefined ? null :
    defoldBuildTarget({ version: editorVersion, sha1: editorSha1 })
  const preview = () => prepare(source, project, asset, editorBuild, protectedRoots, signal)
  const { plan, root, destination, files, entries, native } = await preview()
  if (key === undefined) return plan
  if (plan.key !== key) throw stale()
  await verifyExportDestination(destination)
  const stage = await createDirectory(join(destination.path, '.asset-viewer-install-'))
  let reservation
  let target
  try {
    for (const { path, sha256, input } of files) {
      signal.throwIfAborted()
      await verifyExportDestination(stage)
      const temporary = join(stage.path, path)
      await mkdir(dirname(temporary), { recursive: true })
      if (!await checkedPath(stage.path, dirname(temporary))) throw stale()
      const result = await readVerifiedFile(root, input, { temporary, signal, changed: stale })
      if (result.hash !== sha256) throw stale()
    }
    if ((await preview()).plan.key !== key) throw stale()
    await verifyExportDestination(destination)
    reservation = await createDirectory(join(destination.path, 'asset-viewer-import-'))
    const prefix = basename(reservation.path) + '/content/'
    const generated = await writeDefoldResources(stage, { folder, entries, native }, signal, prefix)
    await verifyExportDestination(stage)
    await writeFile(join(stage.path, 'asset-viewer-import.json'), JSON.stringify({
      sourceFiles: files.map(({ path, sha256 }) => ({ path, sha256 })), generated,
    }, null, 2) + '\n', { flag: 'wx', signal })
    await beforePublish?.()
    await verifyExportDestination(destination)
    await verifyExportDestination(stage)
    await verifyExportDestination(reservation)
    signal.throwIfAborted()
    await rename(stage.path, join(reservation.path, 'content'))
    target = join(reservation.path, 'content')
    return { ...plan, directory: target, collection: '/' + prefix + generated.collection,
      ...(generated.textureProfiles && { textureProfiles: '/' + prefix + generated.textureProfiles }),
      objects: generated.objects.map(({ prototype }) => '/' + prefix + prototype) }
  } finally {
    if (!target) {
      await removeDirectory(destination, stage)
      await removeDirectory(destination, reservation)
    }
  }
}
