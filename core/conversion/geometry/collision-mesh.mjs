export const collisionMeshValueLimit = 8192

export function validCollisionVertices(vertices, minimum = 3, maximum = 8192) {
  return Array.isArray(vertices) && vertices.length >= minimum * 3 && vertices.length <= maximum * 3 &&
    vertices.length % 3 === 0 && vertices.every(value => Number.isFinite(value) && Math.abs(value) <= 1e8)
}

export function validCollisionMesh(vertices, indices) {
  if (!validCollisionVertices(vertices) || !Array.isArray(indices) || indices.length < 3 ||
      indices.length % 3 !== 0 || vertices.length + indices.length > collisionMeshValueLimit) return false
  const points = vertices.length / 3
  for (let at = 0; at < indices.length; at += 3) {
    const [a, b, c] = [indices[at], indices[at + 1], indices[at + 2]]
    if (![a, b, c].every(index => Number.isSafeInteger(index) && index >= 0 && index < points) ||
        a === b || a === c || b === c) return false
  }
  return true
}
