import { unit } from './standard-slots.mjs'

const fade = '_ALPHABLEND_ON'
const premultiplied = '_ALPHAPREMULTIPLY_ON'
const alphaTest = '_ALPHATEST_ON'

export function standardSurface({ numbers, keywords }) {
  const { _Mode: mode = 0, _Cutoff: cutoff, _SrcBlend: source, _DstBlend: destination, _ZWrite: depthWrite } = numbers
  const active = new Set(keywords)
  if (mode === 0 || mode === 1) {
    return {
      mode, alphaMode: mode === 1 ? 'MASK' : 'OPAQUE',
      ...(mode === 1 && { alphaCutoff: unit(cutoff ?? .5) }),
      ...((active.has(fade) || active.has(premultiplied) || mode === 0 && active.has(alphaTest)) && { issue: 'unsupported-alpha' }),
    }
  }
  const straightAlpha = mode === 2 && source === 5 && active.has(fade) && !active.has(premultiplied)
  const premultiplies = mode === 3 && source === 1 && active.has(premultiplied) && !active.has(fade)
  if (destination === 10 && depthWrite === 0 && !active.has(alphaTest) && (straightAlpha || premultiplies)) {
    return { mode, alphaMode: 'BLEND', ...(premultiplies && { issue: 'transparent-specular-approximation' }) }
  }
  return { mode, alphaMode: null, issue: 'unsupported-alpha' }
}
