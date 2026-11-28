export const detailSlots = ['_DetailMask', '_DetailAlbedoMap', '_DetailNormalMap']
export const detailKeywords = ['_DETAIL_MULX2', '_DETAIL_SCALED']

export function standardDetailActive(active) {
  return active.has('_DETAIL_MULX2')
}

export function standardDetailUv(material) {
  return Number((material.numbers._UVSec ?? 0) !== 0)
}

export function urpDetailActive(active) {
  return detailKeywords.some(keyword => active.has(keyword))
}
