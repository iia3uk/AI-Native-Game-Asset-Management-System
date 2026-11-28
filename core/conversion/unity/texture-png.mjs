import { createWriteStream } from 'node:fs'
import { open } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { createDeflate } from 'node:zlib'
import { checkedPath } from '../../files/asset-files.mjs'
import { sameSource } from '../../files/hash.mjs'
import { pngChunk, pngHeader } from '../../files/png.mjs'

const batchBytes = 256 * 1024
const end = pngChunk('IEND', Buffer.alloc(0))

export async function writeUnityTexturePng(root, source, target, { width, height, textureColorSpace }, signal, preview) {
  const input = await open(source.path, 'r')
  try {
    if (!sameSource(source.info, await input.stat()) || !await checkedPath(root, source.path)) return false
    const rows = preview ? previewRows(input, width, height, preview) : scanlines(input, width, height)
    await pipeline(rows, createDeflate(), async function* (compressed) {
      yield pngHeader(preview?.width ?? width, preview?.height ?? height, {
        alpha: true, linear: textureColorSpace === 'linear', srgb: textureColorSpace === 'srgb',
      })
      for await (const chunk of compressed) yield pngChunk('IDAT', chunk)
      yield end
    }, createWriteStream(target, { flags: 'wx' }), { signal })
    return sameSource(source.info, await input.stat()) && Boolean(await checkedPath(root, source.path))
  } finally {
    await input.close()
  }
}

async function* scanlines(input, width, height) {
  const stride = width * 4
  const batchRows = Math.floor(batchBytes / stride)
  const pixels = Buffer.alloc(batchRows * stride)
  for (let top = height; top > 0;) {
    const rows = Math.min(top, batchRows)
    const length = rows * stride
    top -= rows
    await readRowBytes(input, pixels, length, top * stride)
    const encoded = Buffer.alloc(rows * (stride + 1))
    for (let row = 0; row < rows; row++) {
      const from = (rows - row - 1) * stride
      pixels.copy(encoded, row * (stride + 1) + 1, from, from + stride)
    }
    yield encoded
  }
}

async function* previewRows(input, width, height, preview) {
  const stride = width * 4
  const source = Buffer.alloc(stride)
  const columns = Array.from({ length: preview.width }, (_, x) => Math.floor((x + 0.5) * width / preview.width) * 4)
  for (let y = 0; y < preview.height; y++) {
    const row = height - 1 - Math.floor((y + 0.5) * height / preview.height)
    await readRowBytes(input, source, stride, row * stride)
    const out = Buffer.alloc(preview.width * 4 + 1)
    for (const [x, at] of columns.entries()) source.copy(out, 1 + x * 4, at, at + 4)
    yield out
  }
}

async function readRowBytes(input, target, length, position) {
  let read = 0
  while (read < length) {
    const { bytesRead } = await input.read(target, read, length - read, position + read)
    if (!bytesRead) throw new Error('Staged Unity texture ended before its recorded size.')
    read += bytesRead
  }
}
