import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const files = [
  './unity.test.mjs',
  '../automation.test.mjs',
  '../unreal-cooked-material.test.mjs',
  '../unreal-iostore.test.mjs',
  '../unreal-loose-cooked-mesh.test.mjs',
  '../unreal-loose-cooked.test.mjs',
  '../unreal-zen-audio.test.mjs',
].map(path => fileURLToPath(new URL(path, import.meta.url)))

const { status, error } = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], {
  env: { ...process.env, ASSET_VIEWER_TEST_CUE4PARSE: '1' },
  stdio: 'inherit',
  windowsHide: true,
})
if (error) console.error(error.message)
process.exitCode = status ?? 1
