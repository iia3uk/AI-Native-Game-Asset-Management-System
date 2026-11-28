import { unit } from './standard-slots.mjs'

export function hdrpSurface({ numbers, keywords, vectors, profile }) {
  const { _SurfaceType: surface, _BlendMode: blend, _SrcBlend: source, _DstBlend: destination,
    _AlphaSrcBlend: sourceAlpha, _AlphaDstBlend: destinationAlpha, _ZWrite: depth,
    _CullMode: cull, _CullModeForward: forwardCull, _DoubleSidedEnable: sides, _AlphaCutoffEnable: alphaClip,
    _AlphaCutoff: cutoff, _EnableBlendModePreserveSpecularLighting: preserve } = numbers
  const invalid = issue => ({ surface, blend, alphaMode: null, issue })
  const active = new Set(keywords)
  const lit = profile !== 'hdrp-unlit'
  const doubleSided = sides === 1
  const clip = alphaClip === 1
  const distortion = numbers._DistortionEnable || numbers._DistortionOnly
  if (!lit && distortion) return invalid('unsupported-material-feature')
  if (![0, 1].includes(sides) || cull !== (doubleSided ? 0 : 2) ||
      (lit && (forwardCull !== cull || active.has('_DOUBLESIDED_ON') !== doubleSided))) return invalid('unsupported-cull')
  if (!keywords || ![0, 1].includes(alphaClip) || active.has('_ALPHATEST_ON') !== clip ||
      active.has('_SURFACE_TYPE_TRANSPARENT') !== (surface === 1)) return invalid('unsupported-alpha')
  const backface = vectors?._DoubleSidedConstants
  const issues = []
  if (lit && doubleSided && (numbers._DoubleSidedNormalMode !== 0 || !backface?.slice(0, 3).every(value => value === -1))) {
    issues.push('hdrp-backface-normal-approximation')
  }
  const surfaceInfo = { surface, blend, doubleSided }
  if (surface === 0 && source === 1 && destination === 0 && sourceAlpha === 1 && destinationAlpha === 0 && depth === 1) {
    return { ...surfaceInfo, alphaMode: clip ? 'MASK' : 'OPAQUE', ...(clip && { alphaCutoff: unit(cutoff ?? .5) }),
      ...(issues.length && { issues }) }
  }
  const refraction = [...active].some(keyword => keyword.startsWith('_REFRACTION_'))
  if (surface === 1 && blend === 0 && !clip && source === 1 && destination === 10 &&
      sourceAlpha === 1 && destinationAlpha === 10 && depth === 0 && (!lit || [0, 1].includes(preserve)) &&
      !refraction && !numbers._RefractionModel && !distortion) {
    if (lit && preserve) issues.push('transparent-specular-approximation')
    return { ...surfaceInfo, alphaMode: 'BLEND', ...(issues.length && { issues }) }
  }
  return invalid('unsupported-alpha')
}
