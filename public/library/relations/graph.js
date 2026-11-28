export function node(tag, text, className) {
  const element = document.createElement(tag)
  if (text !== undefined) element.textContent = text
  if (className) element.className = className
  return element
}

export function relationTree({ asset, members, edges }) {
  const items = new Map([...members.map(item => [item.path, item]), [asset.path, asset]])
  const adjacency = new Map()
  for (const edge of edges) {
    if (!items.has(edge.from) || !items.has(edge.to)) continue
    if (!adjacency.has(edge.from)) adjacency.set(edge.from, [])
    adjacency.get(edge.from).push(edge)
  }
  const expanded = new Set()
  function branch(source) {
    const root = { item: source, children: [] }
    const queue = [root]
    expanded.add(source.path)
    for (const current of queue) {
      for (const { to, evidence } of adjacency.get(current.item.path) ?? []) {
        const shared = expanded.has(to)
        const child = { item: items.get(to), children: [], evidence, shared }
        current.children.push(child)
        if (!shared) {
          expanded.add(to)
          queue.push(child)
        }
      }
    }
    return root
  }
  const primary = branch(asset)
  const other = []
  // Start disconnected components at a source where possible so their chains stay together.
  const incoming = new Set()
  for (const [from, references] of adjacency) {
    if (!expanded.has(from)) for (const { to } of references) incoming.add(to)
  }
  for (const item of members) if (!expanded.has(item.path) && !incoming.has(item.path)) other.push(branch(item))
  for (const item of members) if (!expanded.has(item.path)) other.push(branch(item))
  return { primary, other }
}

export function renderGraph(container, group, labels, { openAsset, openDocument }) {
  function entry({ item, children, evidence, shared }) {
    const li = node('li')
    li.dataset.path = item.path
    const card = node('div', undefined, 'relation-node')
    const role = item.role ? labels.roles[item.role] ?? labels.roles.dependency : labels.current
    const kind = node('span', Number.isInteger(item.lod) ? role + ' · LOD ' + item.lod : role, 'relation-role')
    kind.dataset.role = item.role ?? 'current'
    const action = item.assetId ? () => openAsset(item.assetId) :
      item.document ? () => openDocument(item.document) : null
    const file = node(action ? 'button' : 'strong', item.name, 'relation-file')
    file.title = item.path
    if (action) {
      file.type = 'button'
      file.addEventListener('click', action)
    }
    card.append(kind, file)
    if (labels.states[item.status]) card.append(node('span', labels.states[item.status], 'relation-state'))
    if (shared) card.append(node('span', labels.shared, 'relation-shared'))
    if (evidence) {
      li.dataset.evidence = evidence
      li.title = evidence === 'file-reference' ? labels.fromFile : labels.fromPackage
    }
    li.append(card)
    if (children.length) li.append(list(children))
    return li
  }
  function list(branches) {
    const ul = node('ul', undefined, 'relation-branches')
    ul.append(...branches.map(entry))
    return ul
  }
  const { primary, other } = relationTree(group)
  container.replaceChildren(list([primary]))
  if (other.length) {
    const heading = node('p', labels.other, 'notice')
    container.append(heading, list(other))
  }
  container.setAttribute('aria-label', labels.graph)
}
