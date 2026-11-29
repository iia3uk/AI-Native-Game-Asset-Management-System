const options = new Map([
  ['globalScale', /^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i],
  ['fileIdsGeneration', /^[12]$/],
  ...['bakeAxisConversion', 'keepQuads', 'preserveHierarchy', 'sortHierarchyByName',
    'swapUVChannels', 'useFileScale', 'useFileUnits', 'weldVertices'].map(key => [key, /^[01]$/]),
])

export function modelGeometryMeta(source) {
  if (!source) return ''
  const importers = [...source.matchAll(/^ModelImporter:[ \t]*\r?$([\s\S]*?)(?=^[^ \t\r\n]|$(?![\s\S]))/gm)]
  if (importers.length !== 1) return ''
  const body = importers[0][1]
  const sections = [...body.matchAll(/^  meshes:[ \t]*\r?$((?:\n {4}[^\r\n]*\r?$)*)/gm)]
  if (sections.length !== 1) return ''
  const values = new Map()
  for (const [, key, value] of sections[0][1].matchAll(/^ {4}(\w+):[ \t]*([^\r\n]*)/gm)) {
    const pattern = options.get(key)
    if (!pattern) continue
    const scalar = Number(value.trim())
    const valid = pattern.test(value.trim()) && (key !== 'globalScale' || (scalar >= 1e-6 && scalar <= 1e6))
    values.set(key, !values.has(key) && valid ? scalar : null)
  }
  const settings = [...values].filter(([, value]) => value !== null)
  if (!settings.length) return ''
  const versions = [...body.matchAll(/^  serializedVersion: ([1-9]\d{0,5})\r?$/gm)]
  const version = versions.length === 1 ? '  serializedVersion: ' + versions[0][1] + '\n' : ''
  return version + '  meshes:\n' + settings.map(([key, value]) => '    ' + key + ': ' + value + '\n').join('')
}
