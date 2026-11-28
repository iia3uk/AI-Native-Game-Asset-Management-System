const dimensions = new Map([['box', 3], ['sphere', 1], ['capsule', 2]])
const vector = (values, length, minimum) => Array.isArray(values) && values.length === length &&
  values.every(value => Number.isFinite(value) && value >= minimum && value <= 1e8)

export function bundleColliders(value) {
  const { status, shapes } = value ?? {}
  if (!['linked', 'partial', 'ambiguous'].includes(status) || !Array.isArray(shapes) || shapes.length > 64 ||
      (status === 'linked' && !shapes.length) || (status === 'ambiguous' && shapes.length)) return null
  const verified = []
  for (const shape of shapes) {
    const { type, center, size, direction } = shape ?? {}
    if (!dimensions.has(type) || !vector(center, 3, -1e8) || !vector(size, dimensions.get(type), 1e-6) ||
        ![0, 1, 2].includes(direction) || (type !== 'capsule' && direction !== 1)) return null
    verified.push({ type, center, size, direction })
  }
  return { status, shapes: verified }
}
