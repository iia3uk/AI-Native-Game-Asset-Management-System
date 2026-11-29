import { BoxGeometry, CylinderGeometry } from 'three'
import { encodeGlb } from '../../core/conversion/glb.mjs'
import { encodePngScanlines } from '../../core/files/png.mjs'

export function checker() {
  const width = 64
  const stride = 1 + width * 3
  const pixels = Buffer.alloc(stride * width)
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const color = (Math.floor(x / 16) + Math.floor(y / 16)) % 2 ? [250, 180, 70] : [25, 115, 170]
      pixels.set(color, y * stride + 1 + x * 3)
    }
  }
  return encodePngScanlines(width, width, pixels, { srgb: true })
}

export function tone() {
  const sampleRate = 22050
  const frames = Math.floor(sampleRate / 4)
  const wave = Buffer.alloc(44 + frames * 2)
  wave.write('RIFF', 0)
  wave.writeUInt32LE(wave.length - 8, 4)
  wave.write('WAVEfmt ', 8)
  wave.writeUInt32LE(16, 16)
  wave.writeUInt16LE(1, 20)
  wave.writeUInt16LE(1, 22)
  wave.writeUInt32LE(sampleRate, 24)
  wave.writeUInt32LE(sampleRate * 2, 28)
  wave.writeUInt16LE(2, 32)
  wave.writeUInt16LE(16, 34)
  wave.write('data', 36)
  wave.writeUInt32LE(frames * 2, 40)
  for (let i = 0; i < frames; i++) {
    const fade = Math.min(i / 300, (frames - i) / 300, 1)
    wave.writeInt16LE(Math.round(fade * 4000 * Math.sin(2 * Math.PI * 660 * i / sampleRate)), 44 + i * 2)
  }
  return wave
}

const texel = rgb => encodePngScanlines(1, 1, Buffer.from([0, ...rgb]))

export function model(animated, { external = false, extendedSkin = false, cubicAnimation = false } = {}) {
  const bufferViews = []
  const accessors = []
  const parts = []
  let length = 0
  function append(data) {
    const raw = Buffer.isBuffer(data) ? data : Buffer.from(data.buffer, data.byteOffset, data.byteLength)
    const result = bufferViews.length
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: raw.length })
    const padding = Buffer.alloc((4 - raw.length % 4) % 4)
    parts.push(raw, padding)
    length += raw.length + padding.length
    return result
  }
  function accessor(data, componentType, type, count, range = {}) {
    const result = accessors.length
    accessors.push({ bufferView: append(data), componentType, count, type, ...range })
    return result
  }
  const floats = (data, type, count, range) => accessor(Float32Array.from(data), 5126, type, count, range)
  const segments = animated ? [
    new BoxGeometry(36, 68, 20).translate(0, -10, 0),
    new CylinderGeometry(2, 27, 36, 4).rotateY(Math.PI / 4).translate(0, 42, 0),
  ] : [new BoxGeometry(84, 72, 26)]
  const positions = [], normals = [], uv = [], tangents = [], indices = [], joints = []
  for (const [joint, geometry] of segments.entries()) {
    geometry.computeTangents()
    const base = positions.length / 3
    positions.push(...geometry.attributes.position.array)
    normals.push(...geometry.attributes.normal.array)
    uv.push(...geometry.attributes.uv.array)
    tangents.push(...geometry.attributes.tangent.array)
    indices.push(...Array.from(geometry.index.array, index => base + index))
    for (let i = 0; i < geometry.attributes.position.count; i++) joints.push(joint, 0, 0, 0)
    geometry.dispose()
  }
  const count = positions.length / 3
  const min = [0, 1, 2].map(axis => Math.min(...positions.filter((_, index) => index % 3 === axis)))
  const max = [0, 1, 2].map(axis => Math.max(...positions.filter((_, index) => index % 3 === axis)))
  const attributes = {
    POSITION: floats(positions, 'VEC3', count, { min, max }),
    NORMAL: floats(normals, 'VEC3', count),
    TEXCOORD_0: floats(uv, 'VEC2', count),
    TANGENT: floats(tangents, 'VEC4', count),
  }
  const primitive = { attributes, material: 0,
    indices: accessor(Uint16Array.from(indices), 5123, 'SCALAR', indices.length) }
  const document = {
    asset: { version: '2.0', generator: 'Asset Viewer Defold demo' },
    scene: 0, scenes: [{ nodes: animated ? [0, 1] : [0] }],
    nodes: [{ name: animated ? 'Mascot' : 'Panel', mesh: 0,
      ...(!animated && { rotation: [0, Math.sin(0.22), 0, Math.cos(0.22)] }) }],
    meshes: [{ name: animated ? 'Mascot' : 'Panel', primitives: [primitive] }],
    materials: [{
      name: 'Checker',
      pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0.25, roughnessFactor: 0.65 },
    }],
    images: [external ? { uri: 'Checker.png' } : { bufferView: append(checker()), mimeType: 'image/png' }],
    textures: [{ source: 0 }], accessors, bufferViews,
  }
  if (animated) {
    document.nodes[0].skin = 0
    document.nodes.push({ name: 'Body', children: [2] }, { name: 'Head', translation: [0, 24, 0] })
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    const inverse = [...identity, ...identity.slice(0, 13), -24, 0, 1]
    const bones = [1, 2]
    if (extendedSkin) {
      for (const name of ['SupportA', 'SupportB', 'SupportC', 'SupportD']) {
        document.nodes[1].children.push(document.nodes.length)
        bones.push(document.nodes.push({ name }) - 1)
        inverse.push(...identity)
      }
      attributes.JOINTS_0 = accessor(Uint8Array.from(Array.from({ length: count }, () => [2, 3, 4, 5]).flat()),
        5121, 'VEC4', count)
      attributes.WEIGHTS_0 = accessor(Uint8Array.from(Array.from({ length: count }, () => [14, 11, 4, 2]).flat()),
        5121, 'VEC4', count, { normalized: true })
      attributes.JOINTS_1 = accessor(Uint8Array.from(joints), 5121, 'VEC4', count)
      attributes.WEIGHTS_1 = accessor(Uint8Array.from(Array.from({ length: count }, () => [224, 0, 0, 0]).flat()),
        5121, 'VEC4', count, { normalized: true })
    } else {
      attributes.JOINTS_0 = accessor(Uint8Array.from(joints), 5121, 'VEC4', count)
      attributes.WEIGHTS_0 = floats(Array.from({ length: count }, () => [1, 0, 0, 0]).flat(), 'VEC4', count)
    }
    document.skins = [{ joints: bones, skeleton: 1, inverseBindMatrices: floats(inverse, 'MAT4', bones.length) }]
    const nod = [[0, 0, 0, 1], [0, 0, Math.sin(0.25), Math.cos(0.25)], [0, 0, 0, 1]]
    const still = [0, 0, 0, 0]
    const values = cubicAnimation ? nod.flatMap(rotation => [...still, ...rotation, ...still]) : nod.flat()
    document.animations = [{
      name: 'Nod',
      samplers: [{
        input: floats([0, 0.5, 1], 'SCALAR', 3, { min: [0], max: [1] }),
        output: floats(values, 'VEC4', values.length / 4),
        ...(cubicAnimation && { interpolation: 'CUBICSPLINE' }),
      }],
      channels: [{ sampler: 0, target: { node: 2, path: 'rotation' } }],
    }]
    for (const rgb of [[255, 159, 115], [128, 128, 255], [235, 255, 255], [25, 15, 4]]) {
      document.textures.push({ source: document.images.length })
      document.images.push({ bufferView: append(texel(rgb)), mimeType: 'image/png' })
    }
    const material = document.materials[0]
    material.pbrMetallicRoughness.metallicRoughnessTexture = { index: 1 }
    material.normalTexture = { index: 2 }
    material.occlusionTexture = { index: 3 }
    material.emissiveTexture = { index: 4 }
    material.emissiveFactor = [0.4, 0.4, 0.4]
  }
  document.buffers = [{ byteLength: length, ...(external && { uri: 'Panel.bin' }) }]
  return external ? { document, binary: Buffer.concat(parts) } : encodeGlb(document, parts, length)
}
