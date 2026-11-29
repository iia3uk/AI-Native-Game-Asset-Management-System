import { open } from 'node:fs/promises'
import { dependencyLocation } from '../../analysis/asset-analysis.mjs'
import { fileInfo } from '../../files/asset-files.mjs'

const chunkLimit = 16 * 1024 ** 2

async function readGltfBytes(handle, size, offset) {
  const buffer = Buffer.alloc(size)
  let read = 0
  while (read < size) {
    const { bytesRead } = await handle.read(buffer, read, size - read, offset + read)
    if (!bytesRead) throw new Error('Incomplete glTF document.')
    read += bytesRead
  }
  return buffer
}

export async function inspectGltf(handle, ext) {
  const { size } = await handle.stat()
  let length = size
  let offset = 0
  let binary
  if (ext === 'glb') {
    const header = await readGltfBytes(handle, 20, 0)
    length = header.readUInt32LE(12)
    offset = 20
    if (header.toString('ascii', 0, 4) !== 'glTF' || header.readUInt32LE(4) !== 2 ||
        header.readUInt32LE(8) !== size || header.toString('ascii', 16) !== 'JSON' || length + offset > size) {
      throw new Error('Invalid glTF 2.0 container.')
    }
    if (length + offset + 8 <= size) {
      const chunk = await readGltfBytes(handle, 8, length + offset)
      const start = length + offset + 8
      const bytes = chunk.readUInt32LE(0)
      if (chunk.toString('latin1', 4) === 'BIN\0' && start + bytes <= size) binary = { start, bytes, size }
    }
  }
  if (length > chunkLimit) throw new Error('The glTF JSON exceeds the generation limit.')
  const document = JSON.parse((await readGltfBytes(handle, length, offset)).toString('utf8').replace(/^\uFEFF/, ''))
  if (document?.asset?.version !== '2.0') throw new Error('Defold export requires glTF 2.0.')
  return { document, binary }
}

export async function readGltfBuffer({ root, entry, document, handle, binary }, index, offset, length) {
  const buffer = document.buffers?.[index]
  const end = offset + length
  if (!Number.isSafeInteger(index) || index < 0 || !Number.isSafeInteger(offset) || offset < 0 ||
      !Number.isSafeInteger(length) || length < 1 || !Number.isSafeInteger(buffer?.byteLength) ||
      end > buffer.byteLength) return null
  if (index === 0 && buffer.uri === undefined && binary) {
    return end <= binary.bytes ? readGltfBytes(handle, length, binary.start + offset) : null
  }
  const link = dependencyLocation(entry.entry, buffer.uri, { uri: true })
  if (link.location === 'embedded') {
    const encoded = /^data:application\/(?:octet-stream|gltf-buffer);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(buffer.uri)
    const data = encoded && Buffer.from(encoded[1], 'base64')
    return data?.length === buffer.byteLength ? data.subarray(offset, end) : null
  }
  const info = link.path && entry.files.includes(link.path) && await fileInfo(root, link.path)
  if (!info || info.info.size < buffer.byteLength) return null
  const external = await open(info.path, 'r')
  try { return await readGltfBytes(external, length, offset) }
  finally { await external.close() }
}
