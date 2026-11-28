import { standardSurface } from './standard-surface.mjs'
import { urpSurface } from './urp-surface.mjs'

export function litSurface(material) {
  switch (material?.profile) {
    case 'standard':
    case 'standard-specular':
      return standardSurface(material)
    case 'urp-lit':
    case 'urp-simple-lit':
      return urpSurface(material)
    default:
      return null
  }
}
