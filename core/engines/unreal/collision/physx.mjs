import { BULK_DATA_FLAG, parseBulkDataHeader, UAssetError } from '@threenative/raw-unreal'
import { collisionMeshValueLimit, validCollisionMesh } from '../../../conversion/geometry/collision-mesh.mjs'
import { requireLayout } from '../package-tables.mjs'

export const complexAsSimple = mode => mode?.split('::').at(-1) === 'CTF_UseComplexAsSimple'
export const physxMeshSource = 'physx-3.4-mesh-v15'

const windowsFormat = 'PhysXPC'
const collisionMeshHeader = Buffer.from('NXS\x01MESH', 'latin1')
const midphaseTags = ['RTRE', 'BV4 ']
const indexWidth = maximum => maximum <= 0xff ? 1 : maximum <= 0xffff ? 2 : 4
const materialIndices = 1
const faceRemap = 1 << 1
const index8 = 1 << 2
const index16 = 1 << 3
const adjacency = 1 << 4
const singleUse = 1 << 3
const inlineFlags = BULK_DATA_FLAG.FORCE_INLINE_PAYLOAD | BULK_DATA_FLAG.SIZE_64_BIT | singleUse

function readMesh(bytes) {
  // The UE PhysX stream holds one regular triangle mesh with no convex entries in this mode.
  requireLayout(bytes.length >= 13 + 28 && bytes[0] === 1 &&
    bytes.readUInt32LE(1) === 0 && bytes.readUInt32LE(5) === 0 && bytes.readUInt32LE(9) === 1)
  const mesh = bytes.subarray(13)
  requireLayout(mesh.subarray(0, 8).equals(collisionMeshHeader) && mesh.readUInt32LE(8) === 15)
  const midphase = midphaseTags[mesh.readUInt32LE(12)]
  const flags = mesh.readUInt32LE(16)
  const vertices = mesh.readUInt32LE(20) * 3
  const triangles = mesh.readUInt32LE(24)
  const indexCount = triangles * 3
  requireLayout(midphase && (flags & ~31) === 0 && (flags & (index8 | index16)) !== (index8 | index16) &&
    vertices >= 9 && indexCount >= 3 && vertices + indexCount <= collisionMeshValueLimit)
  const width = flags & index8 ? 1 : flags & index16 ? 2 : 4
  const indexOffset = 28 + vertices * 4
  const geometryEnd = indexOffset + indexCount * width
  let tail = geometryEnd + (flags & materialIndices ? triangles * 2 : 0)
  if (flags & faceRemap) {
    requireLayout(tail + 4 <= mesh.length)
    tail += 4 + triangles * indexWidth(mesh.readUInt32LE(tail))
  }
  if (flags & adjacency) tail += indexCount * 4
  requireLayout(tail + 8 + 32 <= mesh.length &&
    mesh.toString('ascii', tail, tail + 4) === midphase && mesh.readUInt32LE(tail + 4) === 2)
  const data = Array.from({ length: vertices }, (_, index) => mesh.readFloatLE(28 + index * 4))
  const indices = Array.from({ length: indexCount }, (_, index) => mesh.readUIntLE(indexOffset + index * width, width))
  requireLayout(validCollisionMesh(data, indices))
  return { type: 'mesh', source: physxMeshSource, vertices: data, indices }
}

export function readCookedPhysX(body, at, nameAt, absoluteStart) {
  // UObject optional GUID, BodySetup GUID, cooked and has-cooked-data booleans, one FFormatContainer entry.
  requireLayout(at + 40 <= body.length)
  const objectGuid = body.readUInt32LE(at)
  requireLayout(objectGuid === 0 || objectGuid === 1)
  const header = at + (objectGuid ? 36 : 20)
  requireLayout(header + 20 <= body.length && body.readUInt32LE(header) === 1 &&
    body.readUInt32LE(header + 4) === 1 && body.readUInt32LE(header + 8) === 1 &&
    nameAt(header + 12) === windowsFormat)
  let bulk
  try {
    bulk = parseBulkDataHeader(body, header + 20, {})
  } catch (error) {
    if (error instanceof UAssetError) throw new RangeError('Invalid Unreal PhysX bulk data', { cause: error })
    throw error
  }
  requireLayout(bulk.storage === 'inline' && bulk.compression === 'none' && (bulk.flags & ~inlineFlags) === 0 &&
    bulk.offsetInFile === absoluteStart + bulk.payloadOffset && bulk.payloadOffset + bulk.sizeOnDisk === body.length)
  return readMesh(body.subarray(bulk.payloadOffset))
}
