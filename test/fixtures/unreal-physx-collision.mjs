const int32 = values => {
  const bytes = Buffer.alloc(values.length * 4)
  for (const [index, value] of values.entries()) bytes.writeUInt32LE(value, index * 4)
  return bytes
}

export function physxOpening({ broken = false, indexBytes = 1 } = {}) {
  const points = []
  const indices = []
  const height = 65
  function surface(x0, x1, y0, y1) {
    const at = points.length / 3
    points.push(x0, y0, height, x1, y0, height, x1, y1, height, x0, y1, height)
    indices.push(at, at + 1, at + 2, at, at + 2, at + 3)
  }
  surface(-100, -50, 150, 350)
  surface(50, 100, 150, 350)
  surface(-50, 50, 300, 350)
  const vertices = Buffer.alloc(points.length * 4)
  points.forEach((value, index) => vertices.writeFloatLE(value, index * 4))
  if (broken) indices[0] = points.length / 3
  const topology = Buffer.alloc(indices.length * indexBytes)
  indices.forEach((value, index) => topology.writeUIntLE(value, index * indexBytes, indexBytes))
  const flags = 1 | 2 | (indexBytes === 1 ? 4 : indexBytes === 2 ? 8 : 0)
  const faces = indices.length / 3
  return Buffer.concat([
    Buffer.from([1]), int32([0, 0, 1]),
    Buffer.from('NXS\x01MESH', 'latin1'), int32([15, 1, flags, points.length / 3, faces]),
    vertices, topology, Buffer.alloc(faces * 2), int32([faces - 1]),
    Buffer.from(Array.from({ length: faces }, (_, index) => index)),
    // The acceleration structure is opaque to the geometry reader.
    Buffer.from('BV4 '), int32([2]), Buffer.alloc(80),
  ])
}

export function physxBodyTail(ref, payload) {
  const metadata = Buffer.concat([int32([0]), Buffer.alloc(16, 1), int32([1, 1, 1]), ref('PhysXPC')])
  const bulk = Buffer.concat([int32([0x48, payload.length, payload.length]), Buffer.alloc(8)])
  return { bytes: Buffer.concat([metadata, bulk, payload]), inlineOffset: metadata.length + 12 }
}
