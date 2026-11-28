import { standardSurface } from './standard-surface.mjs'
import { urpSurface } from './urp-surface.mjs'
import { hdrpSurface } from './hdrp-surface.mjs'
import { builtinUnlitSurface } from './unlit-profile.mjs'

export function bundleSurface(material) {
  switch (material?.profile) {
    case 'standard':
    case 'standard-specular':
      return standardSurface(material)
    case 'urp-lit':
    case 'urp-simple-lit':
    case 'urp-unlit':
      return urpSurface(material)
    case 'hdrp-lit':
    case 'hdrp-unlit':
      return hdrpSurface(material)
    case 'builtin-unlit':
      return builtinUnlitSurface(material)
    default:
      return null
  }
}
