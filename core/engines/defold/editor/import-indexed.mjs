import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { copyHandoffMedia } from '../../../catalog/projects/handoff/copy.mjs'
import { prepareIndexedDefoldAsset } from '../../../catalog/projects/handoff/plan.mjs'
import { writeHandoffManifest } from '../../../catalog/projects/handoff/manifest.mjs'
import { IndexConflictError, IndexInputError } from '../../../index/index-errors.mjs'
import { createDirectory, removeDirectory } from '../../../packages/export/directories.mjs'
import { exportDestination, verifyExportDestination, verifyExportSpace } from '../../../packages/export/plan.mjs'
import { buildDefoldHandoff } from '../bob.mjs'
import { selectDefoldBob } from '../builder-selection.mjs'
import { defoldBuildTarget, matchesDefoldBuild } from '../build-target.mjs'
import { readDefoldProject } from '../project.mjs'
import { defoldLayout, writeDefoldResources } from '../resources.mjs'
import { installDefoldHandoff } from './install.mjs'

export const editorBuild = ({ editorVersion, editorSha1 }) => editorVersion === undefined && editorSha1 === undefined ? null :
  defoldBuildTarget({ version: editorVersion, sha1: editorSha1 })

export async function importIndexedDefoldAsset(index, asset, project, options) {
  const build = editorBuild(options)
  const builder = await selectDefoldBob({ defoldTarget: build, platform: 'Desktop' }, options.signal)
  return importIndexedMedia(index, project, options, builder, async ({ physics, matched }) => {
    const { folder, files, entry, bytes } = await prepareIndexedDefoldAsset(index, asset, {
      physics, importDirectory: options.importDirectory, signal: options.signal,
      defoldVersion: build?.version ?? builder?.stamp.version,
    })
    const native = { ...defoldLayout(folder, asset, [entry]), physics }
    if (matched) native.profile = builder.profile
    if (builder) Object.assign(native, { bob: builder.stamp, compatibility: 'bob-build-planned' })
    const manifest = { version: 1, project: { engine: 'defold' }, collection: { id: asset },
      folder, entries: [entry], files: files.map(({ path, sha256, size }) => ({ path, sha256, size })), native }
    return { manifest, files, bytes }
  })
}

export async function importIndexedMedia(index, project, options, builder, prepareMedia) {
  const { key, editorVersion, editorSha1, protectedRoots, signal } = options
  const build = editorBuild(options)
  const matched = Boolean(build?.sha1 && matchesDefoldBuild(build, builder?.stamp))
  async function prepare() {
    const { file, physics, settingsSha256 } = await readDefoldProject(project, { scanResources: false, signal })
    const roots = [...protectedRoots, ...index.libraries().map(library => library.root), ...index.packageStorage.paths()]
    const destination = await exportDestination(dirname(file), roots)
    const { manifest, files, bytes, collection } = await prepareMedia({ physics, matched, roots, destination })
    const { entries, native } = manifest
    const reviewKey = createHash('sha256').update(JSON.stringify([destination, settingsSha256, build, manifest])).digest('hex')
    const plan = { key: reviewKey, targetProject: file, profile: native.profile,
      assets: entries.filter(entry => entry.entry).map(entry => entry.source), files: files.length,
      bytes, compatibility: native.compatibility, bob: native.bob,
      collisionIssues: [...new Set(entries.flatMap(entry => entry.defold?.collisionIssues ?? []))],
      ...(collection && { collectionName: manifest.collection.name, skipped: entries.filter(entry => !entry.entry) }) }
    return { plan, manifest, files, destination, roots }
  }
  const { plan, manifest, files, destination, roots } = await prepare()
  if (key === undefined) return plan
  const stale = () => new IndexConflictError('Данные или проект изменились. Проверьте импорт снова.')
  if (key !== plan.key) throw stale()
  if (!plan.assets.length) throw new IndexInputError('В коллекции нет готовых к импорту ассетов.')
  const temporary = await exportDestination(tmpdir(), [...roots, destination.path])
  await Promise.all([verifyExportSpace(temporary.path, plan.bytes), verifyExportSpace(destination.path, plan.bytes)])
  await verifyExportDestination(temporary)
  const stage = await createDirectory(join(temporary.path, 'asset-viewer-editor-'))
  try {
    await copyHandoffMedia(stage, files, signal)
    if (builder) {
      const resources = await writeDefoldResources(stage, manifest, signal)
      Object.assign(manifest.native, await buildDefoldHandoff(stage, resources, builder, signal))
    }
    await verifyExportDestination(stage)
    await writeHandoffManifest(stage.path, manifest, signal)
    const installOptions = { editorVersion, editorSha1, protectedRoots: roots, signal }
    const reviewed = await installDefoldHandoff(stage.path, plan.targetProject, installOptions)
    const installed = await installDefoldHandoff(stage.path, plan.targetProject, {
      ...installOptions, key: reviewed.key, beforePublish: async () => {
        if ((await prepare()).plan.key !== key) throw stale()
      },
    })
    return { ...plan, ...installed, key, compatibility: manifest.native.compatibility, bob: manifest.native.bob }
  } finally {
    await removeDirectory(temporary, stage)
  }
}
