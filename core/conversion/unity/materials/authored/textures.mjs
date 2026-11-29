import { posix } from 'node:path'
import { readPngRgb } from '../../../../files/png-rgb.mjs'
import { embeddedPng } from '../../../../files/png-structure.mjs'
import { bundleImage } from '../bundle-image.mjs'

function rgbaPixels(bytes, signal, normal = false, flipGreen = false) {
  const image = readPngRgb(bytes, signal)
  if (!image || image.channels === 4 && !normal) return image
  const { width, height, rows } = image
  const rowBytes = width * 4 + 1
  const output = image.channels === 4 ? rows : Buffer.alloc(rowBytes * height)
  for (let y = 0; y < height; y++) {
    signal?.throwIfAborted()
    let from = y * image.rowBytes + 1
    let to = y * rowBytes + 1
    for (let x = 0; x < width; x++, from += image.channels, to += 4) {
      output[to] = rows[from]
      // The shared normal painter flips packed Unity green. Prepare original RGB maps in that basis.
      output[to + 1] = normal && !flipGreen ? 255 - rows[from + 1] : rows[from + 1]
      output[to + 2] = rows[from + 2]
      output[to + 3] = 255
    }
  }
  return { width, height, channels: 4, rows: output, rowBytes }
}

export async function readPackageMaterialTexture(root, sources, reference, signal, defaultSrgb) {
  if (reference?.fileID !== '2800000' || !reference.guid) return null
  const entry = sources.byGuid.get(reference.guid)
  const importer = sources.textureImporters?.get(reference.guid)
  const colorSpace = importer?.colorSpace ?? (!importer?.normalMap && defaultSrgb?.has(reference.guid) ? 'srgb' : null)
  if (entry?.kind !== 'texture' || !entry.output?.startsWith('Source/') ||
      !/\.png$/i.test(entry.output) || !colorSpace || importer?.convertToNormal) return null
  const artifact = { path: entry.output, size: entry.size, sha256: entry.hash }
  const bytes = await bundleImage(root, { artifact }, signal)
  const dimensions = bytes && embeddedPng(bytes, 0)
  if (!dimensions || dimensions.end !== bytes.length) return null
  const normal = importer?.normalMap === true
  return {
    id: entry.id, name: posix.basename(entry.output), artifact, bytes,
    width: dimensions.width, height: dimensions.height, sampler: importer?.sampler,
    textureEncoding: normal ? 'rgb-normal' : 'rgba32', textureColorSpace: normal ? 'linear' : colorSpace,
    readPixels: (input, activeSignal) => rgbaPixels(input, activeSignal, normal, importer?.flipGreen === true),
  }
}
