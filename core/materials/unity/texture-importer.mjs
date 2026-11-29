import { unityCollection } from './yaml.mjs'

export function unityTextureImporter(meta) {
  if (!/^TextureImporter:[ \t]*\r?$/m.test(meta)) return null
  const flag = name => meta.match(new RegExp(`^ +${name}:[ \\t]*([01])[ \\t]*\\r?$`, 'm'))?.[1]
  const srgb = flag('sRGBTexture')
  const flip = flag('flipGreenChannel')
  const type = meta.match(/^  textureType:[ \t]*(\d+)[ \t]*\r?$/m)?.[1]
  const convertToNormal = flag('convertToNormalMap')
  const sampling = unityCollection(meta, 'textureSettings')
  const setting = name => Number(sampling.match(new RegExp(`^    ${name}:[ \\t]*(\\d+)[ \\t]*\\r?$`, 'm'))?.[1])
  const filter = setting('filterMode')
  const wrapU = setting('wrapU')
  const wrapV = setting('wrapV')
  const anisotropy = setting('aniso')
  const mipmaps = flag('enableMipMap')
  const sampler = [0, 1, 2].includes(filter) && [0, 1, 2, 3].includes(wrapU) && [0, 1, 2, 3].includes(wrapV) &&
    anisotropy >= 0 && anisotropy <= 16 && mipmaps !== undefined
    ? { filter, wrapU, wrapV, anisotropy, mipmaps: mipmaps === '1' } : null
  return {
    colorSpace: srgb === undefined ? null : srgb === '1' ? 'srgb' : 'linear',
    normalMap: type === undefined ? null : type === '1',
    flipGreen: flip === undefined ? null : flip === '1',
    convertToNormal: convertToNormal === undefined ? null : convertToNormal === '1',
    ...(sampler && { sampler }),
  }
}
