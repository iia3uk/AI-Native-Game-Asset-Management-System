import { standardSurface } from './standard-surface.mjs'
import { urpSurface } from './urp-lit.mjs'

export function litSurface(material) {
  switch (material?.profile) {
    case 'standard':
    case 'standard-specular':
      return standardSurface(material)
    case 'urp-lit':
      return urpSurface(material)
    default:
      return null
  }
}
