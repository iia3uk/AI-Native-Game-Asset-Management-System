import { pathKey } from '../../files/asset-files.mjs'

export const groupEdgeLimit = 256

export function packageEdges(root, asset, rows, links) {
  const anchors = new Map([[root, asset.path]])
  for (const [row, { files, role }] of rows) {
    if (row === root || !files.length) continue
    const preferred = files.filter(file => file.role === role)
    const choices = preferred.length ? preferred : files
    const document = choices.find(file => file.document)
    const model = role === 'model' && choices.find(file => file.ext === 'glb')
    const chosen = document || model || choices[0]
    anchors.set(row, chosen.libraryPath ?? chosen.path)
  }
  const edges = []
  for (const [source, targets] of links) {
    const from = anchors.get(source)
    if (!from) continue
    for (const target of targets) {
      const to = anchors.get(target)
      if (to) edges.push({ from, to, evidence: 'package-link' })
    }
  }
  return edges
}

export function groupEdges(asset, members, fileReferences, packageLinks = []) {
  const paths = new Map(members.map(({ path }) => [pathKey(path), path]))
  paths.set(pathKey(asset.path), asset.path)
  const known = new Map()
  let truncated = false
  function add(input, target, evidence) {
    const from = paths.get(pathKey(input))
    const to = paths.get(pathKey(target))
    if (!from || !to || from === to) return
    const key = from + '\0' + to
    if (known.has(key)) return
    if (known.size >= groupEdgeLimit) {
      truncated = true
      return
    }
    known.set(key, { from, to, evidence })
  }
  for (const file of fileReferences) add(file.via ?? asset.path, file.path, 'file-reference')
  for (const { from, to, evidence } of packageLinks) add(from, to, evidence)
  return { edges: [...known.values()], truncated }
}
