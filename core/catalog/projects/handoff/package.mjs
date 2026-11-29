import { basename, extname, join, relative } from 'node:path'
import { inside, pathKey, portablePath } from '../../../files/asset-files.mjs'
import { IndexConflictError, IndexInputError } from '../../../index/index-errors.mjs'
import { packageArtifactPaths, recordedArtifact } from '../../../packages/artifact-files.mjs'
import { isUnrealLoose } from '../../../packages/unreal/loose/source.mjs'
import { isUnrealArchive } from '../../../packages/unreal/containers.mjs'
import { readPackageResult } from '../../../packages/manifest-page.mjs'
import { handoffProfile } from './profile.mjs'
import { defoldPackageBatches } from './package-batches.mjs'
import { linkedUnrealModel } from './unreal-linked.mjs'
import { prefabMethod } from '../../../conversion/unity/text-prefab/documents.mjs'
import { modelRemapMethod } from '../../../conversion/unity/materials/model-remap/publish.mjs'
import { addPrefabSources, coveredPrefabSource } from './unity-prefab-sources.mjs'

const { models, images, audio } = handoffProfile('defold')
const formats = new Set([...models, ...images, ...audio])
const extension = path => extname(path).slice(1).toLowerCase()
const maxCandidates = 5000

export async function prepareDefoldPackage(index, id, importDirectory, signal) {
  const job = index.jobs.get(id)
  if (job?.type !== 'package-import' || job.status !== 'completed') {
    throw new IndexInputError('Выберите завершённый импорт Unity или Unreal.')
  }
  const library = index.libraries().find(item => item.id === job.result.library?.id)
  const scan = job.result.scanJobId && index.jobs.get(job.result.scanJobId)
  if (!library || scan?.status !== 'completed') throw new IndexConflictError('Дождитесь индексации файлов импорта.')
  const managed = await readPackageResult(importDirectory, job)
  if (!managed || !inside(managed.directory, library.root)) throw new IndexConflictError('Результат импорта недоступен.')
  const format = job.result.report?.packageFormat ?? managed.manifest.data.source?.format
  if (typeof format !== 'string' || (!format.startsWith('unity') && !isUnrealLoose(format) && !isUnrealArchive(format))) {
    throw new IndexInputError('Выберите завершённый импорт Unity или Unreal.')
  }
  const candidates = new Map()
  const completePrefabs = new Set()
  const useLinked = (isUnrealLoose(format) || isUnrealArchive(format)) && linkedUnrealModel(index, managed, library, signal)
  for (const asset of managed.assets) {
    signal.throwIfAborted()
    const seen = new Set()
    const available = packageArtifactPaths(asset).filter(file => recordedArtifact(file) &&
      formats.has(extension(file.path)) && !/preview|animation|collision/i.test(file.role ?? ''))
    const originalModel = available.find(file => file.role === 'source' && models.includes(extension(file.path)))
    // Keep the source-relative dependency paths for byte-identical original copies.
    const artifacts = originalModel ? available.filter(file => file.method !== 'original-copy' ||
      file.sha256 !== originalModel.sha256 || extension(file.path) !== extension(originalModel.path)) : available
    const lods = artifacts.filter(file => models.includes(extension(file.path)) && Number.isInteger(file.lod))
    const best = lods.length ? Math.min(...lods.map(file => file.lod)) : null
    const replaced = new Set(artifacts.filter(file => models.includes(extension(file.path)) &&
        (!Number.isInteger(file.lod) || file.lod === best) && file.from !== file.path).map(file => file.from))
    artifacts.sort((a, b) => models.indexOf(extension(a.path)) - models.indexOf(extension(b.path)))
    for (const output of artifacts) {
      if (models.includes(extension(output.path)) &&
          ((Number.isInteger(output.lod) && output.lod !== best) || replaced.has(output.path))) continue
      const file = useLinked ? await useLinked(output, artifacts) : output
      const absolute = join(managed.directory, file.path)
      if (!inside(library.root, absolute)) continue
      const path = portablePath(relative(library.root, absolute))
      const key = pathKey(path)
      const stem = models.includes(extension(path)) ? pathKey(path.slice(0, -extname(path).length)) : file.sha256
      if (seen.has(stem)) continue
      seen.add(stem)
      const prior = candidates.get(key)
      if (prior && prior.sha256 !== file.sha256) throw new IndexConflictError('Хеши файлов в отчёте импорта различаются.')
      const prefab = ['unity-editor+blender', prefabMethod].includes(file.method) && file.format === 'glb' &&
        typeof asset.sourcePath === 'string' && extension(asset.sourcePath) === 'prefab' && asset.id
      const role = prefab && (file.role === 'prefab' && file.unityGUID !== asset.id ? undefined : file.role)
      const remapped = file.format === 'glb' && file.method === modelRemapMethod && extension(asset.sourcePath ?? '') === 'fbx'
      const sourceModel = format.startsWith('unity') && file.format === 'glb' &&
        extension(asset.sourcePath ?? '') === 'fbx' && (file.method === 'blender' || remapped) &&
        { guid: asset.id, sha256: asset.hash, scene: file.sourceScene }
      candidates.set(key, { path, sha256: file.sha256, prefab, role,
        ...(role === 'prefab' && file.method === 'unity-editor+blender' && { ownedSourceModels: file.ownedSourceModels }),
        ...(sourceModel && { sourceModel }),
        ...((role === 'prefab' || remapped) && { embeddedTextures: file.embeddedSourceTextures }) })
      if (candidates.size > maxCandidates) throw new IndexInputError('Выберите часть библиотеки для экспорта Defold.')
    }
  }
  const files = [...candidates.values()]
  const members = []
  const textureDependencies = new Set()
  const coveredModels = new Map()
  for (let start = 0; start < files.length; start += 256) {
    signal.throwIfAborted()
    const rows = index.assetPaths(library.id, files.slice(start, start + 256).map(item => item.path))
    for (const row of rows) {
      const candidate = candidates.get(pathKey(row.path))
      if (row.hash !== candidate.sha256) continue
      members.push(row)
      if (row.kind === 'model') {
        const { analysis } = index.inspect(row.id, { libraryIds: [library.id] }) ?? {}
        if (analysis?.dependenciesComplete && analysis.metrics.triangles > 0 &&
            analysis.dependencies.every(link => link.status === 'embedded' || link.status === 'available')) {
          if (candidate.role === 'prefab') {
            completePrefabs.add(candidate.prefab)
            addPrefabSources(coveredModels, candidate, analysis.metrics)
          }
          if (candidate.sourceModel) candidate.metrics = analysis.metrics
          if (analysis.dependencies.some(link => link.role === 'image' && link.status === 'embedded') &&
              Array.isArray(candidate.embeddedTextures) && candidate.embeddedTextures.length <= 128) {
            for (const image of candidate.embeddedTextures) {
              if (!image || !recordedArtifact(image) || !images.includes(extension(image.path))) continue
              const absolute = join(managed.directory, image.path)
              if (!inside(library.root, absolute)) continue
              const key = pathKey(portablePath(relative(library.root, absolute)))
              if (candidates.get(key)?.sha256 === image.sha256) textureDependencies.add(key)
            }
          }
        }
        for (const link of analysis?.dependencies ?? []) {
          if (link.role === 'image' && link.status === 'available') textureDependencies.add(pathKey(link.path))
        }
      }
    }
  }
  const objects = members.filter(row => {
    const key = pathKey(row.path)
    const candidate = candidates.get(key)
    return !textureDependencies.has(key) && (candidate.role !== 'component' || !completePrefabs.has(candidate.prefab)) &&
      !coveredPrefabSource(coveredModels, candidate, candidate.metrics)
  })
  if (!objects.length) throw new IndexInputError('В результате импорта нет индексированных GLB, glTF, изображений или звуков для Defold.')
  objects.sort((a, b) => a.path.localeCompare(b.path, 'en'))
  const name = (basename(job.packagePath ?? library.name).replace(/\.[^./\\]+$/, '') || 'Пакет').slice(0, 70) + ' · Defold'
  const result = index.projects.fromDefoldPackage(id, library.id, name, defoldPackageBatches(objects))
  return { ...result, matched: objects.length, unavailable: files.length - members.length }
}
