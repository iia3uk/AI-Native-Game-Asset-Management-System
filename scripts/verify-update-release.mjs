import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'

const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
const [folder = 'release'] = process.argv.slice(2)
const name = `Asset-Viewer-${version}-x64-Setup.exe`
const setup = join(folder, name)
const manifest = await readFile(join(folder, 'latest.yml'), 'utf8')
const { size } = await stat(setup)
const hash = createHash('sha512')
for await (const chunk of createReadStream(setup)) hash.update(chunk)
const digest = hash.digest('base64')
const expected = [`version: ${version}`, 'files:', `  - url: ${name}`, `    sha512: ${digest}`,
  `    size: ${size}`, `path: ${name}`, `sha512: ${digest}`]
if (manifest.trim().split(/\r?\n/).slice(0, expected.length).join('\n') !== expected.join('\n')) {
  throw new Error('latest.yml must describe the public Setup and its SHA-512.')
}
const blocks = JSON.parse(gunzipSync(await readFile(setup + '.blockmap'), { maxOutputLength: 32 * 1024 ** 2 }))
const [file] = blocks.files
if (blocks.version !== '2' || blocks.files.length !== 1 || file.name !== 'file' || file.offset !== 0 ||
    file.checksums.length !== file.sizes.length || file.sizes.some(size => !Number.isSafeInteger(size) || size <= 0) ||
    file.sizes.reduce((sum, size) => sum + size, 0) !== size) {
  throw new Error('The generated Setup block map does not cover the public installer.')
}
console.log('Verified the update manifest and block map for ' + name)
