export function bundleGlbParts(bytes) {
  if (bytes.length < 28 || bytes.toString('ascii', 0, 4) !== 'glTF' ||
      bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) return null
  const end = 20 + bytes.readUInt32LE(12)
  if (bytes.length < end + 8 || bytes.toString('ascii', 16, 20) !== 'JSON' ||
      bytes.toString('ascii', end + 4, end + 8) !== 'BIN\0' || bytes.readUInt32LE(end) !== bytes.length - end - 8) return null
  const document = JSON.parse(bytes.toString('utf8', 20, end))
  return { document, data: bytes.subarray(end + 8) }
}
