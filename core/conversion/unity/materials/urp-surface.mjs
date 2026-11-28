import { unit } from './standard-slots.mjs'

const transparentKeyword = '_SURFACE_TYPE_TRANSPARENT'
const premultipliedKeyword = '_ALPHAPREMULTIPLY_ON'
const modulatedKeyword = '_ALPHAMODULATE_ON'

export function urpSurface({ numbers, keywords, profile }) {
  const { _Surface: surface, _Blend: blend, _AlphaClip: clip, _Cull: cull, _Cutoff: cutoff,
    _SrcBlend: source, _DstBlend: destination, _ZWrite: depthWrite, _BlendModePreserveSpecular: preserve,
    _SrcBlendAlpha: sourceAlpha, _DstBlendAlpha: destinationAlpha } = numbers
  const active = new Set(keywords)
  const invalid = issue => ({ surface, blend, alphaMode: null, issue })
  if (cull !== 0 && cull !== 2) return invalid('unsupported-cull')
  const doubleSided = cull === 0
  const clipped = clip === 1
  if (!keywords || ![0, 1].includes(clip) || clipped !== active.has('_ALPHATEST_ON') ||
      active.has(modulatedKeyword)) return invalid('unsupported-alpha')
  const transparent = active.has(transparentKeyword)
  const premultiplied = active.has(premultipliedKeyword)
  if (surface === 0 && !transparent && !premultiplied &&
      source === 1 && destination === 0 && sourceAlpha === 1 && destinationAlpha === 0 && depthWrite === 1) {
    return { surface, blend, alphaMode: clipped ? 'MASK' : 'OPAQUE', doubleSided,
      ...(clipped && { alphaCutoff: unit(cutoff ?? .5) }) }
  }
  const lit = profile !== 'urp-unlit'
  const supportedAlpha = (!lit || preserve === 0) && source === 5 && !premultiplied ||
    lit && preserve === 1 && source === 1 && premultiplied
  if (surface === 1 && transparent && blend === 0 && !clipped && supportedAlpha &&
      destination === 10 && sourceAlpha === 1 && destinationAlpha === 10 && depthWrite === 0) {
    return { surface, blend, alphaMode: 'BLEND', doubleSided,
      ...(premultiplied && { issue: 'transparent-specular-approximation' }) }
  }
  return invalid('unsupported-alpha')
}
