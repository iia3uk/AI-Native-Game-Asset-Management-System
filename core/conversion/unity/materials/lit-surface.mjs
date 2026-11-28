import { standardSurface } from './standard-surface.mjs'
import { urpSurface } from './urp-surface.mjs'
import { hdrpSurface } from './hdrp-lit.mjs'

export function litSurface(material) {
  switch (material?.profile) {
    case 'standard':
    case 'standard-specular':
      return standardSurface(material)
    case 'urp-lit':
    case 'urp-simple-lit':
      return urpSurface(material)
    case 'hdrp-lit':
      return hdrpSurface(material)
    default:
      return null
  }
}
