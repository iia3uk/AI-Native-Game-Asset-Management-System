import { BackSide, DoubleSide, Matrix4, Vector3 } from 'three'

const baseDirection = new Vector3(1.15, .68, 1.45).normalize()
const minFacing = .18
const rangeLimit = 256
const samplesPerRange = 12

// Look at the visible triangles in the active material slots, using the same winding as WebGL.
export function frameDirection(parts, layers, center, distance) {
  const eye = center.clone().addScaledVector(baseDirection, distance)
  const world = new Matrix4()
  const instance = new Matrix4()
  const a = new Vector3(), b = new Vector3(), c = new Vector3()
  const normal = new Vector3()
  const view = new Vector3()
  let largestArea = 0
  let preferred = baseDirection
  let remaining = rangeLimit

  for (const { mesh } of parts) {
    if (!remaining) break
    if (!mesh.visible || !layers.test(mesh.layers) || mesh.isBatchedMesh) continue
    const { geometry, material, matrixWorld } = mesh
    const { index, drawRange } = geometry
    const limit = index?.count ?? geometry.attributes.position.count
    const ranges = Array.isArray(material) ? geometry.groups : [{ start: 0, count: limit, materialIndex: 0 }]
    const materials = Array.isArray(material) ? material : [material]
    const instances = mesh.isInstancedMesh ? Math.min(3, mesh.count) : 1
    if (!instances) continue
    const mirrored = matrixWorld.determinantAffine() < 0

    for (const range of ranges) {
      if (!remaining) break
      remaining--
      const surface = materials[range.materialIndex]
      const start = Math.max(range.start, drawRange.start)
      const end = Math.min(limit, range.start + range.count, drawRange.start + drawRange.count)
      const faces = Math.floor((end - start) / 3)
      if (!surface?.visible || surface.opacity <= 0 || faces <= 0) continue
      const sign = mirrored === (surface.side === BackSide) ? 1 : -1
      const samples = Math.min(Math.floor(samplesPerRange / instances), faces)

      for (let i = 0; i < instances; i++) {
        world.copy(matrixWorld)
        if (mesh.isInstancedMesh) {
          mesh.getMatrixAt(Math.floor(i * mesh.count / instances), instance)
          world.multiply(instance)
        }
        for (let sample = 0; sample < samples; sample++) {
          const offset = start + Math.floor(sample * faces / samples) * 3
          mesh.getVertexPosition(index?.getX(offset) ?? offset, a).applyMatrix4(world)
          mesh.getVertexPosition(index?.getX(offset + 1) ?? offset + 1, b).applyMatrix4(world)
          mesh.getVertexPosition(index?.getX(offset + 2) ?? offset + 2, c).applyMatrix4(world)
          view.copy(a).add(b).add(c).multiplyScalar(1 / 3)
          view.subVectors(eye, view).normalize()
          normal.crossVectors(b.sub(a), c.sub(a))
          const area = normal.length()
          if (!Number.isFinite(area) || area === 0) continue
          normal.multiplyScalar(sign / area)
          const facing = normal.dot(view)
          if ((surface.side === DoubleSide ? Math.abs(facing) : facing) >= minFacing) return baseDirection
          if (area <= largestArea) continue
          largestArea = area
          if (surface.side === DoubleSide && facing < 0) normal.negate()
          preferred = normal.clone()
        }
      }
    }
  }
  return preferred
}
