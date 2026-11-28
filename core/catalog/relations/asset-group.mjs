import { posix } from 'node:path'
import { fileInfo, pathKey } from '../../files/asset-files.mjs'
import { readVerifiedFile } from '../../files/read-verified.mjs'
import { IndexConflictError } from '../../index/index-errors.mjs'
import { sharedDirectoryAvailable } from '../../packages/storage/shared.mjs'
import { packageGroup } from './package-graph.mjs'
import { groupEdges } from './group-edges.mjs'

const reportDocumentBytes = 1024 ** 2
const partLimit = 128
const roles = new Map([['image', 'texture'], ['material-library', 'material'], ['buffer', 'buffer']])
const unavailable = () => new IndexConflictError('Состав ассета изменился. Обновите карточку.')

function fromAnalysis(analysis, root) {
  const items = new Map()
  const references = []
  const issues = []
  const embedded = new Map()
  for (const dependency of analysis.dependencies) {
    const role = roles.get(dependency.role) ?? 'dependency'
    if (dependency.status === 'embedded') {
      embedded.set(role, (embedded.get(role) ?? 0) + 1)
    } else if (dependency.path && dependency.path !== root.path) {
      references.push({ path: dependency.path, via: dependency.via })
      const key = pathKey(dependency.path)
      if (items.has(key)) continue
      items.set(key, { path: dependency.path, libraryPath: dependency.path, role, evidence: 'file-reference',
        ext: posix.extname(dependency.path).slice(1).toLowerCase(), via: dependency.via })
    } else if (!dependency.path) {
      const issue = issues.find(issue => issue.role === role && issue.status === dependency.status)
      if (issue) issue.count++
      else issues.push({ role, status: dependency.status, count: 1 })
    }
  }
  for (const [role, count] of [['skeleton', analysis.metrics.skins], ['animation', analysis.metrics.animations]]) {
    if (count > 0) embedded.set(role, count)
  }
  return { items, references, issues, embedded: [...embedded].map(([role, count]) => ({ role, count })) }
}

async function memberState(file, indexed, asset, directory) {
  if (file.conflict || indexed && file.sha256 && (indexed.hash !== file.sha256 ||
      file.size !== undefined && file.size !== indexed.size)) return { status: 'changed' }
  const snapshot = await fileInfo(file.sha256 ? directory : asset.root, file.path)
  if (!snapshot) return { status: 'missing' }
  if (indexed && (snapshot.info.size !== indexed.size || snapshot.info.mtimeMs !== indexed.mtime ||
      snapshot.info.ctimeMs !== indexed.ctime)) return { status: 'changed' }
  if (file.size !== undefined && snapshot.info.size !== file.size) return { status: 'changed' }
  if (file.document && snapshot.info.size <= reportDocumentBytes) return { status: 'document' }
  if (indexed) return { status: 'indexed', assetId: indexed.id }
  return { status: 'unindexed' }
}

const publicAsset = ({ id, libraryId, name, path, ext }) => ({ id, libraryId, name, path, ext })
const primaryFormat = new Map([['glb', 0], ['gltf', 1], ['fbx', 2], ['obj', 3], ['vrm', 4]])

function canonicalMember(members) {
  return members.filter(item => item.status === 'indexed' && item.role === 'model' && item.evidence === 'package-output').sort((a, b) =>
    (a.lod ?? 0) - (b.lod ?? 0) || (primaryFormat.get(a.ext) ?? 10) - (primaryFormat.get(b.ext) ?? 10) ||
    a.path.localeCompare(b.path, 'en'))[0]
}

function stillVisible(index, asset) {
  if (index.asset(asset.id)?.generation !== asset.generation) throw unavailable()
}

async function resolveGroup(index, id, { importDirectory, libraryIds }) {
  const snapshot = index.inspect(id, { libraryIds })
  const { asset, analysis } = snapshot ?? {}
  if (!asset || asset.missingSince) return null
  const storage = index.libraryStorage(asset.libraryId)
  if (storage && !sharedDirectoryAvailable(storage)) return null
  const file = await fileInfo(asset.root, asset.path)
  if (!file) return null
  const [indexedSource] = index.assetPaths(asset.libraryId, [asset.path])
  if (!indexedSource || file.info.size !== indexedSource.size || file.info.mtimeMs !== indexedSource.mtime ||
      file.info.ctimeMs !== indexedSource.ctime) throw unavailable()
  const pkg = await packageGroup(index, asset, importDirectory)
  const { items, references, issues, embedded } = fromAnalysis(analysis, asset)
  for (const file of pkg.members ?? []) items.set(pathKey(file.libraryPath ?? file.path), file)
  const inputs = [...items.values()].slice(0, partLimit)
  const lookup = new Map(index.assetPaths(asset.libraryId, inputs.map(item => item.libraryPath).filter(Boolean))
    .map(row => [pathKey(row.path), row]))
  const documents = new Map()
  const members = await Promise.all(inputs.map(async file => {
    const { path, libraryPath, ext, role, evidence, via, lod } = file
    const indexed = libraryPath && lookup.get(pathKey(libraryPath))
    const state = await memberState(file, indexed, asset, pkg.directory)
    if (state.status === 'document') documents.set(path, file)
    return { path: libraryPath ?? path, name: posix.basename(path), ext, role, evidence, ...(via && { via }),
      ...(Number.isInteger(lod) && lod >= 0 && lod < 256 && { lod }), ...state,
      ...(state.status === 'document' && { document: path }) }
  }))
  const states = new Map(members.map(member => [pathKey(member.path), member.status]))
  for (const member of members) {
    if (member.via && member.status === 'indexed' && states.get(pathKey(member.via)) !== 'indexed') {
      delete member.assetId
      member.status = 'changed'
    }
  }
  stillVisible(index, asset)
  const primary = pkg.origin && canonicalMember(members)
  const parts = members.filter(member => member.assetId !== asset.id)
  const { edges, truncated } = groupEdges(asset, parts, references, pkg.edges)
  const group = { asset: publicAsset(asset), primaryId: primary?.assetId ?? asset.id,
    members: parts, edges, embedded, issues: [...issues, ...(pkg.issues ?? [])],
    packageStatus: pkg.status, ...(pkg.origin && { origin: pkg.origin }),
    truncated: Boolean(truncated || pkg.truncated || analysis.dependenciesTruncated || inputs.length < items.size) }
  return { asset, group, documents, directory: pkg.directory }
}

export async function assetGroup(index, id, options) {
  return (await resolveGroup(index, id, options))?.group
}

export async function assetGroupDocument(index, id, key, options) {
  if (typeof key !== 'string' || !key || key.length > 4096) return null
  const context = await resolveGroup(index, id, options)
  const artifact = context?.documents.get(key)
  if (!artifact) return null
  const { directory, asset } = context
  const file = await fileInfo(directory, artifact.path)
  if (!file || file.info.size > reportDocumentBytes || artifact.size !== undefined && file.info.size !== artifact.size) throw unavailable()
  const verified = await readVerifiedFile(directory, file, { capture: file.info.size, signal: options.signal, changed: unavailable })
  if (verified.hash !== artifact.sha256) throw unavailable()
  let data
  try { data = JSON.parse(verified.prefix.toString('utf8')) } catch { throw unavailable() }
  if (!data || typeof data !== 'object') throw unavailable()
  stillVisible(index, asset)
  return { name: posix.basename(artifact.path), role: artifact.role, data }
}
