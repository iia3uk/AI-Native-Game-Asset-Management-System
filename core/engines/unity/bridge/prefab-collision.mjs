const axes = 'Unity XYZ'
const extent = new Map([['box', 3], ['sphere', 1], ['capsule', 2]])
const finiteVector = (values, length, minimum) => Array.isArray(values) && values.length === length &&
  values.every(value => Number.isFinite(value) && value >= minimum && value <= 1e8)

export function verifiedPrefabCollision(value) {
  const { status, shapes } = value ?? {}
  if (!['linked', 'partial'].includes(status) || !Array.isArray(shapes) || shapes.length > 64 ||
      (status === 'linked' && !shapes.length)) return null
  const verified = []
  for (const shape of shapes) {
    const { type, center, rotation, size } = shape ?? {}
    if (!extent.has(type) || !finiteVector(center, 3, -1e8) || !finiteVector(size, extent.get(type), 1e-6) ||
        !finiteVector(rotation, 4, -1) || Math.abs(Math.hypot(...rotation) - 1) > 0.001) return null
    verified.push({ type, center, rotation, size })
  }
  return { status, shapes: verified }
}

export function prefabCollisionDocument(entry, model, value) {
  const collision = verifiedPrefabCollision(value)
  return collision && { version: 1, axisOrder: axes, lengthUnit: 'm',
    prefabGuid: entry.id, sourceSha256: entry.hash, modelSha256: model.sha256, ...collision }
}

export function isPrefabCollisionSource(document, row, modelHash) {
  return /^[a-f0-9]{32}$/.test(row.id ?? '') && typeof row.hash === 'string' &&
    document.prefabGuid === row.id && document.sourceSha256 === row.hash && document.modelSha256 === modelHash &&
    document.axisOrder === axes && document.lengthUnit === 'm'
}
