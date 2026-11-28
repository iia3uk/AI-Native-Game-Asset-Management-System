import { execFile } from 'node:child_process'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

export async function buildAssetBundleFixture(root, editor) {
  return buildFixture(root, editor, ['BuildFixture.cs', 'BuildTextures.cs', 'BuildSprites.cs', 'BuildAtlas.cs', 'BuildAudio.cs',
    'BuildMaterials.cs', 'BuildMaterialScenes.cs', 'BuildPbrMaterials.cs', 'BuildSkin.cs', 'BuildSkinClips.cs'],
  'AssetViewerBundleFixture.Build', 'fixture.bundle')
}

export function buildLargeTextureFixture(root, editor) {
  return buildFixture(root, editor, ['BuildLargeTextures.cs'], 'AssetViewerLargeTextures.Build', 'large-textures.bundle')
}

export function buildCollisionFixture(root, editor) {
  return buildFixture(root, editor, ['BuildCollision.cs'], 'AssetViewerCollisionFixture.Build', 'collision.bundle',
    { 'com.unity.modules.physics': '1.0.0' })
}

export function buildLargeAtlasFixture(root, editor) {
  return buildFixture(root, editor, ['BuildAtlas.cs'], 'AssetViewerAtlasFixture.BuildLarge', 'Atlas/large-atlas.bundle')
}

export function buildSpecularFixture(root, editor) {
  return buildFixture(root, editor, ['BuildMaterials.cs', 'BuildPbrMaterials.cs', 'BuildSpecularMaterials.cs'],
    'AssetViewerSpecularFixture.Build', 'specular.bundle')
}

export function buildStandardDetailFixture(root, editor) {
  return buildFixture(root, editor, ['BuildMaterials.cs', 'BuildPbrMaterials.cs', 'BuildStandardDetail.cs'],
    'AssetViewerStandardDetailFixture.Build', 'standard-detail.bundle')
}

export function buildUrpFixture(root, editor) {
  return buildFixture(root, editor, ['BuildMaterials.cs', 'BuildPbrMaterials.cs', 'BuildUrpMaterials.cs'],
    'AssetViewerUrpFixture.Build', 'urp-lit.bundle', { 'com.unity.render-pipelines.universal': '17.3.0' }, 240_000)
}

export function buildUrpDetailFixture(root, editor) {
  return buildFixture(root, editor, ['BuildMaterials.cs', 'BuildPbrMaterials.cs', 'BuildUrpMaterials.cs', 'BuildUrpDetail.cs'],
    'AssetViewerUrpDetailFixture.Build', 'urp-detail.bundle', { 'com.unity.render-pipelines.universal': '17.3.0' }, 240_000)
}

export function buildSimpleLitFixture(root, editor) {
  return buildFixture(root, editor, ['BuildMaterials.cs', 'BuildPbrMaterials.cs', 'BuildUrpMaterials.cs', 'BuildSimpleLitMaterials.cs'],
    'AssetViewerSimpleLitFixture.Build', 'urp-simple-lit.bundle', { 'com.unity.render-pipelines.universal': '17.3.0' }, 240_000)
}

export function buildHdrpFixture(root, editor) {
  return buildFixture(root, editor, ['BuildMaterials.cs', 'BuildPbrMaterials.cs', 'BuildHdrpMaterials.cs'],
    'AssetViewerHdrpFixture.Build', 'hdrp-lit.bundle', { 'com.unity.render-pipelines.high-definition': '17.3.0' }, 300_000)
}

export function buildHdrpDetailFixture(root, editor) {
  return buildFixture(root, editor, ['BuildMaterials.cs', 'BuildPbrMaterials.cs', 'BuildHdrpDetail.cs'],
    'AssetViewerHdrpDetailFixture.Build', 'hdrp-detail.bundle', { 'com.unity.render-pipelines.high-definition': '17.3.0' }, 300_000)
}

export function buildUrpUnlitFixture(root, editor) {
  return buildFixture(root, editor, ['BuildMaterials.cs', 'BuildPbrMaterials.cs', 'BuildUrpMaterials.cs',
    'BuildUnlitScenes.cs', 'BuildUrpUnlit.cs'],
    'AssetViewerUrpUnlitFixture.Build', 'urp-unlit.bundle', { 'com.unity.render-pipelines.universal': '17.3.0' }, 240_000)
}

export function buildHdrpUnlitFixture(root, editor) {
  return buildFixture(root, editor, ['BuildMaterials.cs', 'BuildPbrMaterials.cs', 'BuildUnlitScenes.cs', 'BuildHdrpUnlit.cs'],
    'AssetViewerHdrpUnlitFixture.Build', 'hdrp-unlit.bundle', { 'com.unity.render-pipelines.high-definition': '17.3.0' }, 300_000)
}

export function buildBuiltinUnlitFixture(root, editor) {
  return buildFixture(root, editor, ['BuildMaterials.cs', 'BuildPbrMaterials.cs', 'BuildUnlitScenes.cs', 'BuildBuiltinUnlit.cs'],
    'AssetViewerBuiltinUnlitFixture.Build', 'builtin-unlit.bundle')
}

async function buildFixture(root, editor, files, entry, output, packages = {}, timeout = 120_000) {
  const project = join(root, 'BundleProject')
  for (const directory of ['Assets/Editor', 'Packages', 'ProjectSettings']) {
    await mkdir(join(project, directory), { recursive: true })
  }
  const log = join(root, 'bundle-fixture-editor.log')
  await Promise.all([
    ...files.map(name =>
      copyFile(new URL('./' + name, import.meta.url), join(project, 'Assets', 'Editor', name))),
    writeFile(join(project, 'Packages', 'manifest.json'), JSON.stringify({
      dependencies: { 'com.unity.modules.animation': '1.0.0', 'com.unity.modules.audio': '1.0.0', ...packages },
    })),
    writeFile(join(project, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: ' + editor.version + '\n'),
  ])
  try {
    await promisify(execFile)(editor.executable, ['-batchmode', '-nographics', '-quit', '-projectPath', project,
      '-executeMethod', entry, '-logFile', log], {
      timeout, killSignal: 'SIGKILL', windowsHide: true,
    })
  } catch (error) {
    throw new Error((await readFile(log, 'utf8').catch(() => error.message)).slice(-6000), { cause: error })
  }
  return join(root, 'Bundles', output)
}
