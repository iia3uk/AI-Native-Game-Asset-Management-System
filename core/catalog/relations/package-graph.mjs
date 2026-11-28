import { createHash } from 'node:crypto'
import { posix, relative } from 'node:path'
import { inside, pathKey, portablePath } from '../../files/asset-files.mjs'
import { packageArtifactPaths, recordedArtifact } from '../../packages/artifact-files.mjs'
import { packageRelationships } from '../../packages/export/dependencies.mjs'
import { readPackageDocument, readPackageResult } from '../../packages/manifest-page.mjs'
import { groupEdgeLimit, packageEdges } from './group-edges.mjs'

const reportLimit = 16 * 1024 ** 2
const linkLimit = 100_000
const groupLimit = 96
const relatedRoles = new Map([
  ['mesh-material', 'material'], ['unreal-model-material', 'material'],
  ['material-texture', 'texture'], ['unreal-material-texture', 'texture'],
  ['unreal-material-parent', 'material'], ['sprite-texture', 'texture'],
  ['mesh-animation', 'animation'], ['unreal-model-animation', 'animation'],
  ['unreal-animation-skeleton', 'skeleton'], ['unreal-skeletal-mesh-skeleton', 'skeleton'],
  ['unreal-actorx-skeleton', 'skeleton'],
])
const explicitRoles = new Map([
  ['model', 'model'], ['textured-model', 'model'], ['material', 'material'], ['texture', 'texture'],
  ['audio', 'audio'], ['animation', 'animation'], ['skeleton', 'skeleton'], ['skeleton-reference', 'skeleton'],
  ['collision-shapes', 'collision'], ['collision-preview', 'collision'],
])
const documentRole = new Set(['material', 'skeleton', 'animation', 'collision'])
const resolved = new Set(['resolved', 'guid-resolved'])
const unknown = new Set(['missing', 'external', 'ambiguous', 'unresolved', 'unavailable', 'incomplete', 'excluded'])

function roleFor(file, row, fallback) {
  const ext = posix.extname(file.path).slice(1).toLowerCase()
  const direct = explicitRoles.get(file.role)
  if (direct) return direct
  if (row.classId === 21 && ext === 'json') return 'material'
  if (row.classId === 74 && ['glb', 'gltf', 'json'].includes(ext)) return 'animation'
  if (file.role === 'source') {
    if (['obj', 'fbx', 'glb', 'gltf', 'vrm'].includes(ext)) return 'model'
    if (['mtl', 'mat'].includes(ext)) return 'material'
    if (['png', 'jpg', 'jpeg', 'tga', 'dds'].includes(ext)) return 'texture'
    if (ext === 'anim') return 'animation'
    return null
  }
  if (['glb', 'gltf', 'fbx', 'obj'].includes(ext)) return fallback ?? 'model'
  if (['png', 'jpg', 'jpeg', 'dds', 'tga', 'webp'].includes(ext)) return 'texture'
  if (['wav', 'ogg', 'mp3'].includes(ext)) return 'audio'
  return fallback && ext === 'json' && documentRole.has(fallback) ? fallback : null
}

function listArtifacts(rows, prefix) {
  return packageArtifactPaths(rows).filter(recordedArtifact).map(file => ({
    ...file, libraryPath: !prefix ? file.path : file.path.startsWith(prefix) ? file.path.slice(prefix.length) : null,
  }))
}

function matchAsset(assets, selected, prefix) {
  const selectedPath = pathKey(prefix + selected.path)
  let chosen
  for (const [ordinal, row] of assets.entries()) {
    if (!packageArtifactPaths(row).some(file => recordedArtifact(file) && pathKey(file.path) === selectedPath &&
        file.sha256 === selected.hash && (file.size === undefined || file.size === selected.size))) continue
    if (chosen) return null
    chosen = { row, ordinal }
  }
  return chosen
}

function traverse(asset, root, links, prefix) {
  const members = new Map()
  const issues = new Map()
  const seen = new Map([[root, null]])
  const rows = new Map()
  const references = new Map()
  let edgeCount = 0
  let truncated = false
  for (const [row, expectedRole] of seen) {
    const files = []
    rows.set(row, { files, role: expectedRole })
    for (const file of listArtifacts(row, prefix)) {
      const role = roleFor(file, row, expectedRole)
      if (!role) continue
      if (members.size >= groupLimit) {
        truncated = true
        break
      }
      const key = pathKey(file.path)
      const previous = members.get(key)
      if (previous && (previous.path !== file.path || previous.sha256 !== file.sha256)) {
        members.set(key, { ...previous, conflict: true })
      } else if (!previous) {
        const ext = posix.extname(file.path).slice(1).toLowerCase()
        members.set(key, { ...file, role, ext, evidence: row === root ? 'package-output' : 'package-link',
          document: ext === 'json' && documentRole.has(role) })
      }
      if (!members.get(key).conflict) files.push(members.get(key))
    }
    for (const { target, info } of links.get(row) ?? []) {
      const role = relatedRoles.get(info.type) ?? (!info.type && info.fileID !== undefined ?
        target ? listArtifacts(target, prefix).map(file => roleFor(file, target)).find(role => documentRole.has(role) || role === 'texture')
          : 'dependency' : null)
      if (!role || info.status === 'builtin') continue
      if (target && resolved.has(info.status)) {
        if (!seen.has(target)) {
          if (seen.size >= groupLimit) {
            truncated = true
            break
          }
          seen.set(target, role)
        }
        if (target !== row && !references.get(row)?.has(target)) {
          if (edgeCount >= groupEdgeLimit) truncated = true
          else {
            if (!references.has(row)) references.set(row, new Set())
            references.get(row).add(target)
            edgeCount++
          }
        }
      } else {
        const status = unknown.has(info.status) ? info.status : 'missing'
        const key = role + ':' + status
        const issue = issues.get(key) ?? { role, status, count: 0 }
        issue.count++
        issues.set(key, issue)
      }
    }
  }
  return { members: [...members.values()], issues: [...issues.values()],
    edges: packageEdges(root, asset, rows, references), truncated }
}

export async function packageGroup(index, asset, importDirectory) {
  const job = index.jobs.completedImport(asset.libraryId)
  if (!job) return { status: 'none' }
  const saved = job.result?.library
  if (saved?.id !== asset.libraryId || pathKey(saved.root ?? '') !== pathKey(asset.root)) return { status: 'unavailable' }
  const managed = await readPackageResult(importDirectory, job, reportLimit)
  if (!managed || !inside(managed.directory, asset.root) || managed.assets.length > 50_000 ||
      managed.assets.some(row => !row || typeof row !== 'object' || Array.isArray(row) ||
        managed.archive && (typeof row.path !== 'string' || row.chunkId !== undefined && typeof row.chunkId !== 'string'))) {
    return { status: 'unavailable' }
  }
  const base = portablePath(relative(managed.directory, asset.root))
  const prefix = base ? base + '/' : ''
  const chosen = matchAsset(managed.assets, asset, prefix)
  if (!chosen) return { status: 'unassociated' }

  const dependencies = await readPackageDocument(managed.directory, 'dependencies', reportLimit)
  const expected = managed.manifest.data.dependenciesSha256
  const validHash = expected === undefined ||
    dependencies && createHash('sha256').update(dependencies.text).digest('hex') === expected
  const list = dependencies?.data?.entries ?? dependencies?.data?.dependencies
  const usable = validHash && Array.isArray(list) && list.length <= linkLimit &&
    list.every(row => row && typeof row === 'object' && !Array.isArray(row))
  const links = usable ? packageRelationships(managed.assets, dependencies.data, managed.archive) : new Map()
  const graph = traverse(asset, chosen.row, links, prefix)
  const missingLods = Array.isArray(chosen.row.missingLods) ? [...new Set(chosen.row.missingLods.filter(lod =>
    Number.isInteger(lod) && lod >= 0 && lod < 256))] : []
  if (missingLods.length) graph.issues.push({ role: 'model', status: 'missing', count: missingLods.length, lods: missingLods })
  if (chosen.row.collisionIssue) graph.issues.push({ role: 'collision', status: 'incomplete', count: 1 })
  return { ...graph, status: usable ? 'linked' : 'report-unavailable',
    directory: managed.directory, origin: { jobId: job.id, asset: chosen.ordinal } }
}
