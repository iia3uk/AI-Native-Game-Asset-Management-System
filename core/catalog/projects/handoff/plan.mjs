import { createHash } from 'node:crypto'
import { dirname, posix } from 'node:path'
import { fileInfo } from '../../../files/asset-files.mjs'
import { isWaveArtifact, modelArtifact } from '../../../conversion/artifacts.mjs'
import { IndexConflictError, IndexInputError } from '../../../index/index-errors.mjs'
import { exportDestination, verifyExportSpace } from '../../../packages/export/plan.mjs'
import { packageHashPattern, validPackageSegment } from '../../../packages/source.mjs'
import { sharedDirectoryAvailable } from '../../../packages/storage/shared.mjs'
import { projectBudget } from '../recommend.mjs'
import { libraryScope, projectId as checkedId } from '../settings.mjs'
import { handoffAssetLimit, handoffProfile } from './profile.mjs'
import { defoldLayout } from '../../../engines/defold/resources.mjs'
import { readDefoldProject } from '../../../engines/defold/project.mjs'
import { defoldComponentOptions } from '../../../engines/defold/components.mjs'
import { bobPlatform } from '../../../engines/defold/bob.mjs'
import { assertBobTarget } from '../../../engines/defold/build-target.mjs'
import { defoldPlatform } from '../../../engines/defold/platforms.mjs'
import { viewerMaterialPlan } from '../../../engines/defold/unreal-materials.mjs'
import { defoldCollisionLookup, packageUses3d } from './collisions.mjs'
import { defoldLodLookup } from './lods.mjs'

const fileLimit = 2000
const byteLimit = 8 * 1024 ** 3
const portableKey = path => path.normalize('NFC').toLowerCase()
const safePath = path => path.length <= 2048 && path.split('/').every(segment => validPackageSegment(segment, 255))
const samePath = (row, asset) => row?.id === asset.id && row.path === asset.path && row.hash === asset.hash && row.size === asset.size

export async function prepareIndexedDefoldAsset(index, id, { physics, importDirectory, signal, defoldVersion }) {
  const details = index.inspect(checkedId(id))
  const asset = details?.asset
  if (!asset || asset.missingSince || !asset.hash) throw new IndexInputError('Выбранный ассет недоступен.')
  const profile = handoffProfile('defold')
  const collisions = defoldCollisionLookup(index, importDirectory, null, signal, defoldVersion)
  const { files, issue, ...options } = await planAsset(index, details, profile, null, {},
    signal, physics, collisions)
  if (!files) throw new IndexInputError('Ассет пока нельзя импортировать в Defold. ' + issue, { code: issue })
  const bytes = files.reduce((total, file) => total + file.size, 0)
  if (files.length > 400 || bytes > byteLimit) throw new IndexInputError('Превышен лимит размера передачи.')
  const source = { id, name: asset.name, ext: asset.ext, path: asset.path, libraryId: asset.libraryId }
  const entry = { source, entry: files[0].path, files: files.map(file => file.path), ...options }
  return { folder: profile.folder, files, entry, bytes }
}

async function indexedFiles(index, asset, paths, folder, signal) {
  const storage = index.libraryStorage(asset.libraryId)
  if (storage && !sharedDirectoryAvailable(storage)) return { issue: 'unavailable' }
  const rows = new Map(index.assetPaths(asset.libraryId, paths).map(row => [row.path, row]))
  if (!samePath(rows.get(asset.path), asset)) return { issue: 'rescan-required' }
  const files = []
  for (const path of paths) {
    signal.throwIfAborted()
    const row = rows.get(path)
    if (!safePath(path)) return { issue: 'unsafe-path' }
    if (!row || !packageHashPattern.test(row.hash ?? '')) return { issue: 'missing-dependency', path }
    const file = await fileInfo(asset.root, path)
    if (!file || file.info.size !== row.size || file.info.mtimeMs !== row.mtime || file.info.ctimeMs !== row.ctime) {
      return { issue: 'rescan-required', path }
    }
    files.push({ root: asset.root, file, id: row.id, libraryId: asset.libraryId, sourcePath: path,
      path: folder + '/' + asset.libraryId + '/' + path, sha256: row.hash, size: row.size })
  }
  return { files }
}

function inspectEntry(index, entry, libraryIds) {
  if (!entry.available || !entry.hash) return { issue: 'unavailable' }
  const details = index.inspect(entry.id, { libraryIds })
  const asset = details?.asset
  if (!asset || asset.missingSince || asset.libraryId !== entry.libraryId || !samePath(asset, entry)) {
    return { issue: 'rescan-required' }
  }
  return details
}

async function planAsset(index, { asset, analysis }, profile, maxFileMiB, limits, signal, physics, authoredCollision, tags) {
  const { ext } = asset
  const formats = asset.kind === 'model' ? profile.models : asset.kind === 'image' ? profile.images : profile.audio
  if (!formats.includes(ext)) return { issue: 'convert-format', formats }
  const budget = maxFileMiB !== null && asset.size > maxFileMiB * 1024 ** 2
    ? 'fail' : index.projectQuality(asset, limits).status
  if (budget === 'fail' || budget === 'unknown') return { issue: 'budget-' + budget }

  const paths = new Set([asset.path])
  if (asset.kind === 'model' && ext !== 'fbx') {
    for (const link of analysis.dependencies) {
      if (link.status === 'embedded') continue
      if (link.status !== 'available') return { issue: 'missing-dependency', path: link.path ?? undefined }
      const extension = posix.extname(link.path).slice(1).toLowerCase()
      const allowed = link.role === 'image' ? profile.images.includes(extension) :
        link.role === 'buffer' ? extension === 'bin' : link.role === 'material-library' && extension === 'mtl'
      if (!allowed) return { issue: 'dependency-format', path: link.path }
      if (link.role === 'image' && !(link.dimensions?.width > 0 && link.dimensions?.height > 0)) {
        return { issue: 'unrecognized-media', path: link.path }
      }
      paths.add(link.path)
    }
    if (!analysis.dependenciesComplete || !(analysis.metrics.triangles > 0)) {
      return { issue: 'incomplete-model' }
    }
  }
  if (asset.kind === 'image' && !(analysis.metrics.width > 0 && analysis.metrics.height > 0)) {
    return { issue: 'unrecognized-media' }
  }
  const restored = physics ? await viewerMaterialPlan(index, asset, limits, signal) : []
  for (const { baseColor, normal } of restored) {
    paths.add(baseColor)
    if (normal) paths.add(normal)
  }
  const result = await indexedFiles(index, asset, [...paths], profile.folder, signal)
  if (!result.files) return result
  const [first] = result.files
  if (restored.length) {
    first.path += '.source'
    if (!safePath(first.path)) return { issue: 'unsafe-path' }
  }
  if ((ext === 'wav' && !await isWaveArtifact(first.file)) ||
      (ext === 'fbx' && !await modelArtifact(asset.root, asset.path, ext, signal))) return { issue: 'unrecognized-media' }
  const notice = ext === 'fbx' ? 'fbx-materials' : profile.audio.includes(ext) ? 'audio-codec' : undefined
  let defold = physics && defoldComponentOptions(tags ? { ...asset, tags } : asset, analysis, physics)
  if (physics && asset.kind === 'model' && !defold?.box && !analysis.metrics.skins && !analysis.metrics.animations) {
    const authored = await authoredCollision(asset, physics)
    if (authored) defold = { ...defold, ...(authored.shapes?.length && {
      shapes: authored.shapes, collisionSha256: authored.sha256,
    }), ...(authored.issues.length && { collisionIssues: authored.issues }) }
  }
  const prefix = profile.folder + '/' + asset.libraryId + '/'
  const unrealMaterials = restored.map(item => ({ ...item, baseColor: prefix + item.baseColor,
    ...(item.normal && { normal: prefix + item.normal }) }))
  return { ...result, ...(notice && { notice }), ...(defold && { defold }), ...(restored.length && { unrealMaterials }) }
}

async function useBudgetLod(index, original, options, lookup, reserved, plan) {
  const { asset, analysis } = original
  const { triangles, skins, animations, hasUV, textures } = analysis.metrics
  if (asset.kind !== 'model' || skins !== 0 || animations !== 0 || !(triangles > options.maxTriangles)) return null
  for (const candidate of await lookup(asset)) {
    if (reserved.has(candidate.asset.id)) continue
    const replacement = inspectEntry(index, candidate.asset, [asset.libraryId])
    if (replacement.issue) continue
    const metrics = replacement.analysis.metrics
    if (metrics.skins !== 0 || metrics.animations !== 0 || !(metrics.triangles < triangles) ||
        (hasUV && !metrics.hasUV) || (textures > 0 && !(metrics.textures > 0))) continue
    const result = await plan(replacement, asset.tags)
    if (!result.files) continue
    reserved.add(candidate.asset.id)
    return { ...result, optimization: { fromLod: candidate.from, toLod: candidate.to,
      path: candidate.asset.path, fromTriangles: triangles, triangles: metrics.triangles } }
  }
  return null
}

export async function prepareProjectHandoff(index, projectId, collectionId, destinationPath, protectedRoots, signal, {
  bob, libraryIds, engine, importDirectory, checkSpace = true, editor, automationProfile,
} = {}) {
  signal.throwIfAborted()
  const project = index.projects.get(projectId)
  if (engine && project.engine !== engine) {
    throw new IndexInputError('Проект не использует выбранный движок.', { code: 'project-engine-mismatch' })
  }
  if (editor && project.archived) throw new IndexInputError('Восстановите проект, чтобы импортировать коллекцию.')
  const platform = automationProfile?.platform ?? project.platform
  const target = automationProfile ? automationProfile.defoldTarget : project.defoldTarget
  if (bob && bob.stamp.platform !== bobPlatform(platform)) {
    throw new IndexConflictError('Платформа проекта изменилась.', { code: 'project-platform-changed' })
  }
  assertBobTarget(target, bob?.stamp)
  const options = { limit: handoffAssetLimit, libraryIds }
  const scope = libraryScope(project, libraryIds)
  const { collection, assets, nextOffset } = index.projects.members(projectId, collectionId, options)
  if (nextOffset !== null) throw new IndexInputError('В одной передаче можно подготовить до 100 ассетов.', { code: 'project-handoff-count' })
  const roots = [...protectedRoots, ...index.libraries().map(library => library.root), ...index.packageStorage.paths()]
  if (project.defoldProject) roots.push(dirname(project.defoldProject))
  const destination = await exportDestination(destinationPath, roots)
  const profile = handoffProfile(project.engine)
  const packageJob = project.engine === 'defold' && project.packageJobId ? index.jobs.get(project.packageJobId) : null
  const use3d = packageUses3d(packageJob) && (scope === undefined || scope.includes(packageJob.result.library?.id))
  const physics = project.engine === 'defold' ? (editor?.physics ?? automationProfile?.physics ?? (project.defoldProject ?
    (await readDefoldProject(project.defoldProject, { scanResources: false, signal })).physics : use3d ? '3D' : '2D')) : null
  const authoredCollision = physics && defoldCollisionLookup(index, importDirectory, packageJob, signal,
    editor?.version ?? bob?.stamp.version ?? target?.version)
  const lods = physics && defoldLodLookup(index, importDirectory, packageJob, signal)
  const texturePreset = physics && defoldPlatform(platform)
  const limits = automationProfile?.limits ?? projectBudget(project)
  const maxFileMiB = automationProfile ? automationProfile.maxFileMiB : project.maxFileMiB
  const reserved = new Set(assets.map(asset => asset.id))
  const planMedia = (details, tags) =>
    planAsset(index, details, profile, maxFileMiB, limits, signal, physics, authoredCollision, tags)
  const files = new Map()
  const spellings = new Map()
  const entries = []
  let bytes = 0
  for (const asset of assets) {
    signal.throwIfAborted()
    const { id, libraryId, name, path, ext } = asset
    const source = { id, libraryId, name, path, ext }
    const inspected = inspectEntry(index, asset, scope)
    let result = inspected.issue ? inspected : await planMedia(inspected)
    if (lods && result.issue === 'budget-fail') {
      result = await useBudgetLod(index, inspected, limits, lods, reserved, planMedia) ?? result
    }
    const { files: input, ...details } = result
    if (!input) {
      entries.push({ source, ...details })
      continue
    }
    for (const file of input) {
      const segments = file.path.split('/')
      let prefix = ''
      for (const segment of segments) {
        prefix = prefix ? prefix + '/' + segment : segment
        const key = portableKey(prefix)
        const prior = spellings.get(key)
        if (prior && prior !== prefix) {
          throw new IndexConflictError('Имена файлов совпадают при переносе между платформами.', { code: 'project-handoff-name' })
        }
        spellings.set(key, prefix)
      }
      const key = portableKey(file.path)
      const prior = files.get(key)
      if (prior) {
        if (prior.id !== file.id || prior.path !== file.path || prior.sha256 !== file.sha256) {
          throw new IndexConflictError('Имена файлов совпадают при переносе между платформами.', { code: 'project-handoff-name' })
        }
        continue
      }
      files.set(key, file)
      bytes += file.size
      if (bytes > byteLimit || files.size > fileLimit) {
        throw new IndexInputError('Превышен лимит размера передачи.', { code: 'project-handoff-size' })
      }
    }
    entries.push({ source, entry: input[0].path, files: input.map(file => file.path), ...details })
  }
  const snapshot = index.projects.members(projectId, collectionId, options)
  if (index.projects.get(projectId).revision !== project.revision || snapshot.nextOffset !== null ||
      JSON.stringify(snapshot.assets.map(asset => asset.id)) !== JSON.stringify(assets.map(asset => asset.id))) {
    throw new IndexConflictError('Коллекция или проект изменились. Проверьте план снова.', { code: 'project-handoff-changed' })
  }
  if (checkSpace && files.size) await verifyExportSpace(destination.path, bytes)
  const manifest = { version: 1, project: { id: projectId, name: project.name, engine: project.engine, platform,
    revision: project.revision }, collection, folder: profile.folder, entries,
    files: [...files.values()].map(({ path, sha256, size }) => ({ path, sha256, size })),
    ...(physics && { native: { ...defoldLayout(profile.folder, collectionId, entries), physics,
      ...(target && { target }), ...(automationProfile && { automationProfile }),
      ...(texturePreset && { texturePreset, textureMaxEdge: limits.maxTextureEdge,
        textureProfiles: profile.folder + '/asset-viewer.texture_profiles' }),
      ...(bob && { profile: bob.profile, compatibility: 'bob-build-planned', bob: bob.stamp }) } }) }
  const key = createHash('sha256').update(JSON.stringify([destination, manifest])).digest('hex')
  const ready = entries.filter(entry => entry.entry).length
  const plan = { ...manifest, key, destination: destination.path, ready, skipped: entries.length - ready, bytes }
  return { plan, manifest, destination, files: [...files.values()] }
}
