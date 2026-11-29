// Verified M_Master_Branch graph: mix(Base.r * Branch_Color, Base.g * Leaf_Coloor, Base.g).
export const branchGraph = 'dfcfdeb452adb42408fd4bc64b45457e3c9ce23727bb39b9f1baab9c75bf6388'

export function branchColors(description, parent) {
  if (parent?.hash !== branchGraph) return null
  const vectors = description.effectiveParameters?.vectors
  if (!Array.isArray(vectors) || vectors.length > 256) return null
  const color = name => {
    const matches = vectors.filter(item => item?.name === name && item.association === 'GlobalParameter' && item.index === -1)
    const value = matches.length === 1 && matches[0].value
    return Array.isArray(value) && value.length === 4 && value.every(x => Number.isFinite(x) && x >= 0 && x <= 16)
      ? value.slice(0, 3) : null
  }
  const branch = color('Branch_Color')
  const leaf = color('Leaf_Coloor')
  return branch && leaf ? { branch, leaf } : null
}
