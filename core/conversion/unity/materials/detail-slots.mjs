export const detailSlots = ['_DetailMask', '_DetailAlbedoMap', '_DetailNormalMap']
export const detailKeywords = ['_DETAIL_MULX2', '_DETAIL_SCALED']

export function urpDetailActive(active) {
  return detailKeywords.some(keyword => active.has(keyword))
}
