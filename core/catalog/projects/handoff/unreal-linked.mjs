import { extname, join, relative } from 'node:path'
import { fileInfo, inside, portablePath } from '../../../files/asset-files.mjs'
import { cookedMeshMethod } from '../../../conversion/unreal/cooked-mesh/geometry.mjs'
import { packageArtifactPaths, recordedArtifact } from '../../../packages/artifact-files.mjs'
import { handoffProfile } from './profile.mjs'

const materialMethods = new Map([
  ['unreal-source-mesh-material-binding', 'unreal-source-mesh'],
  ['unreal-cooked-mesh-material-binding', cookedMeshMethod],
])
const images = handoffProfile('defold').images
const mediaFormats = new Set(['bin', ...images])
const extension = path => extname(path).slice(1).toLowerCase()
const measuredFields = ['vertices', 'triangles', 'meshes', 'materials', 'textures', 'hasUV', 'skins', 'animations', 'bones']

export function linkedUnrealModel(index, managed, library, signal) {
  const recorded = new Map()
  for (const asset of managed.assets) {
    signal.throwIfAborted()
    for (const file of packageArtifactPaths(asset)) {
      if (!recordedArtifact(file) || !mediaFormats.has(extension(file.path))) continue
      const absolute = join(managed.directory, file.path)
      if (!inside(library.root, absolute)) continue
      const path = portablePath(relative(library.root, absolute))
      const prior = recorded.get(path)
      recorded.set(path, recorded.has(path) && prior !== file.sha256 ? null : file.sha256)
    }
  }

  const currentFiles = new Map()
  function current(row) {
    if (!currentFiles.has(row.path)) {
      currentFiles.set(row.path, fileInfo(library.root, row.path).then(file =>
        file?.info.size === row.size && file.info.mtimeMs === row.mtime && file.info.ctimeMs === row.ctime))
    }
    return currentFiles.get(row.path)
  }

  return async (packed, variants) => {
    if (packed.format !== 'glb' || packed.role !== 'model') return packed
    const alternatives = variants.filter(file => file.path === packed.from && file.format === 'gltf' &&
      extension(file.path) === 'gltf' && file.role === 'model' && file.lod === packed.lod &&
      materialMethods.get(file.method) === packed.method)
    if (alternatives.length !== 1) return packed
    const linked = alternatives[0]
    const absolute = [packed, linked].map(file => join(managed.directory, file.path))
    if (!absolute.every(path => inside(library.root, path))) return packed
    const paths = absolute.map(path => portablePath(relative(library.root, path)))
    const rows = new Map(index.assetPaths(library.id, paths).map(row => [row.path, row]))
    const original = rows.get(paths[0])
    const candidate = rows.get(paths[1])
    if (original?.hash !== packed.sha256 || candidate?.hash !== linked.sha256 ||
        !await current(original) || !await current(candidate)) return packed
    const { analysis } = index.inspect(candidate.id, { libraryIds: [library.id] }) ?? {}
    const baseline = index.inspect(original.id, { libraryIds: [library.id] })?.analysis
    const metrics = analysis?.metrics
    if (!analysis?.dependenciesComplete || !metrics || !baseline?.metrics || !(metrics.triangles > 0) ||
        metrics.skins !== 0 || metrics.animations !== 0 || !metrics.hasUV ||
        measuredFields.some(key => metrics[key] !== baseline.metrics[key])) return packed
    const dependencies = analysis.dependencies
    if (!dependencies.some(link => link.role === 'image') || !dependencies.some(link => link.role === 'buffer') ||
        dependencies.some(link => link.status !== 'available' || (link.role === 'image' ?
          !images.includes(extension(link.path)) || !(link.dimensions?.width > 0 && link.dimensions?.height > 0) :
          link.role !== 'buffer' || extension(link.path) !== 'bin'))) return packed
    const required = [...new Set(dependencies.map(link => link.path))]
    const media = index.assetPaths(library.id, required)
    if (media.length !== required.length || media.some(row => !row.hash || row.hash !== recorded.get(row.path))) return packed
    for (const row of media) {
      signal.throwIfAborted()
      if (!await current(row)) return packed
    }
    return linked
  }
}
