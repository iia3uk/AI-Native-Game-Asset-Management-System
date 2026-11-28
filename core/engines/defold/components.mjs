const axes = ['x', 'y', 'z']
const vector = values => values.map((value, axis) => axes[axis] + ': ' + value).join(' ')

export function defoldComponentOptions(asset, analysis, physics) {
  const tileTags = asset.tags.filter(tag => /^defold-tiles-/i.test(tag))
  const box = asset.tags.some(tag => tag.toLowerCase() === 'defold-box')
  const result = {}
  if (tileTags.length > 0) {
    const dimensions = tileTags.length === 1 && /^defold-tiles-(\d{1,4})x(\d{1,4})$/i.exec(tileTags[0])
    const { width, height } = analysis.metrics
    const [w, h] = dimensions ? dimensions.slice(1).map(Number) : [0, 0]
    if (asset.kind === 'image' && w > 0 && h > 0 && width >= w && height >= h &&
        width % w === 0 && height % h === 0 && width / w * (height / h) <= 4096) result.tile = { width: w, height: h }
    else result.tileIssue = 'tile-dimensions'
  }
  if (box) {
    const { bounds, skins, animations } = analysis.metrics
    const is2d = physics === '2D'
    if (asset.kind === 'model' && bounds?.kind === 'scene-aabb' && !skins && !animations) {
      const half = bounds.size.map((size, axis) => is2d && axis === 2 ? 1 : size / 2)
      const center = bounds.min.map((min, axis) => is2d && axis === 2 ? 0 : min + bounds.size[axis] / 2)
      if (validBox({ half, center })) result.box = { half, center }
    }
    if (!result.box) result.boxIssue = 'collision-bounds'
  }
  return Object.keys(result).length ? result : undefined
}

function validVector(values, minimum) {
  return Array.isArray(values) && values.length === 3 &&
    values.every(value => Number.isFinite(value) && value >= minimum && value <= 1e8)
}

function validBox(box) {
  return validVector(box?.half, 1e-5) && validVector(box?.center, -1e8)
}

export function collisionText(box) {
  if (!validBox(box)) throw new Error('Invalid Defold box bounds.')
  return 'type: COLLISION_OBJECT_TYPE_STATIC\nmass: 0\nfriction: 0.5\nrestitution: 0\n' +
    'group: "asset"\nmask: "actor"\nembedded_collision_shape { shapes { shape_type: TYPE_BOX position { ' +
    vector(box.center) + ' } rotation { w: 1 } index: 0 count: 3 } ' +
    box.half.map(value => 'data: ' + value).join(' ') + ' }\n'
}

export function tileSourceText(image, { width, height }) {
  if (![width, height].every(value => Number.isSafeInteger(value) && value > 0 && value <= 9999)) {
    throw new Error('Invalid Defold tile size.')
  }
  return 'image: ' + image + '\ntile_width: ' + width + '\ntile_height: ' + height +
    '\nanimations { id: "tile" start_tile: 1 end_tile: 1 playback: PLAYBACK_NONE }\n'
}
