import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { createInflate, crc32, inflateSync } from 'node:zlib'

async function readTextureChunks(manifest, output, name, method) {
  const entry = manifest.assets.find(asset => asset.name === name)
  assert.ok(entry, 'Missing decoded PNG: ' + name)
  assert.equal(entry.artifact.method, method + '-' + (entry.sprite ? 'sprite-' : '') + entry.textureEncoding)
  const png = await readFile(join(output, entry.artifact.path))
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [entry.width, entry.height, 6])
  const chunks = new Map()
  const idat = []
  for (let at = 8; at < png.length;) {
    const size = png.readUInt32BE(at)
    const type = png.toString('ascii', at + 4, at + 8)
    const end = at + 8 + size
    assert.equal(crc32(png.subarray(at + 4, end)), png.readUInt32BE(end))
    const data = png.subarray(at + 8, end)
    if (type === 'IDAT') idat.push(data)
    else chunks.set(type, data)
    at += size + 12
  }
  assert.equal(chunks.has('gAMA'), entry.textureColorSpace === 'linear')
  assert.equal(chunks.has('sRGB'), entry.textureColorSpace === 'srgb')
  if (chunks.has('gAMA')) assert.equal(chunks.get('gAMA').readUInt32BE(), 100_000)
  if (chunks.has('sRGB')) assert.deepEqual(chunks.get('sRGB'), Buffer.from([0]))
  return { entry, idat }
}

export async function readTexture(manifest, output, name, method = 'assetstools-unityfs') {
  const { entry, idat } = await readTextureChunks(manifest, output, name, method)
  const pixels = inflateSync(Buffer.concat(idat))
  const pixel = (x, y) => {
    const offset = y * (entry.width * 4 + 1) + 1 + x * 4
    return [...pixels.subarray(offset, offset + 4)]
  }
  return { entry, pixel }
}

export async function sampleTexture(manifest, output, name, points) {
  const { entry, idat } = await readTextureChunks(manifest, output, name, 'assetstools-unityfs')
  const stride = entry.width * 4 + 1
  const samples = points.map(([x, y]) => ({ start: y * stride + 1 + x * 4, bytes: Buffer.alloc(4) }))
  let offset = 0
  for await (const chunk of Readable.from(idat).pipe(createInflate())) {
    const end = offset + chunk.length
    for (const { start, bytes } of samples) {
      const first = Math.max(start, offset)
      const last = Math.min(start + 4, end)
      if (first < last) chunk.copy(bytes, first - start, first - offset, last - offset)
    }
    offset = end
  }
  assert.equal(offset, stride * entry.height)
  return { entry, pixels: samples.map(({ bytes }) => [...bytes]), chunkCount: idat.length }
}
