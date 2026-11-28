import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { AssetIndex } from '../core/index/asset-index.mjs'
import { assetGroup } from '../core/catalog/relations/asset-group.mjs'
import { relationTree } from '../public/library/relations/graph.js'
import { fixtureTexture } from './fixtures/unitypackage.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

test('logical catalog follows exact library paths, opens indexed dependents and checks changed files', async t => {
  const root = await testDirectory(t)
  const imports = join(root, 'data', 'imports')
  const library = join(root, 'library')
  const other = join(root, 'other-library')
  await Promise.all([mkdir(join(library, 'paint'), { recursive: true }), mkdir(other)])
  const mesh = 'mtllib paint/Oak.mtl\no Oak\nv 0 0 0\nv 1 0 0\nv 0 1 0\nusemtl Paint\nf 1 2 3\n'
  await Promise.all([
    writeFile(join(library, 'Oak.obj'), mesh),
    writeFile(join(library, 'paint', 'Oak.mtl'), 'newmtl Paint\nmap_Kd bark.png\nmap_Bump missing.png\n'),
    writeFile(join(library, 'paint', 'bark.png'), fixtureTexture),
    writeFile(join(library, 'bark.png'), fixtureTexture),
    writeFile(join(other, 'bark.png'), fixtureTexture),
  ])

  const index = await AssetIndex.open(join(root, 'data', 'index.sqlite'))
  const selected = await index.connect(library)
  const unrelated = await index.connect(other)
  let primary, textureId
  try {
    await index.scan(selected.id)
    await index.scan(unrelated.id)
    primary = index.search({ q: 'oak.obj' }).assets[0]
    const group = await assetGroup(index, primary.id, { importDirectory: imports, libraryIds: [selected.id] })
    assert.equal(group.primaryId, primary.id)
    assert.equal(group.packageStatus, 'none')
    assert.deepEqual(group.members.map(({ path, role, status }) => [path, role, status]), [
      ['paint/Oak.mtl', 'material', 'indexed'], ['paint/bark.png', 'texture', 'indexed'], ['paint/missing.png', 'texture', 'missing'],
    ])
    const bark = group.members[1]
    textureId = bark.assetId
    assert.equal(index.asset(bark.assetId).libraryId, selected.id)
    assert.equal(bark.via, 'paint/Oak.mtl')
    assert.deepEqual(group.edges, [
      { from: 'Oak.obj', to: 'paint/Oak.mtl', evidence: 'file-reference' },
      { from: 'paint/Oak.mtl', to: 'paint/bark.png', evidence: 'file-reference' },
      { from: 'paint/Oak.mtl', to: 'paint/missing.png', evidence: 'file-reference' },
    ])
    assert.equal(group.asset.root, undefined)
    assert.equal(await assetGroup(index, primary.id, { importDirectory: imports, libraryIds: [unrelated.id] }), undefined)
  } finally { await index.close() }

  const server = await startServer(root)
  try {
    const assetRoute = '/api/index/assets/' + primary.id
    const relation = await server.request(assetRoute + '/related')
    assert.equal(relation.status, 200)
    assert.equal((await relation.json()).members[1].assetId, textureId)
    const opened = await server.post('/api/index/assets/' + textureId + '/open', {})
    assert.equal(opened.status, 200)
    const { folder, fileId } = await opened.json()
    assert.equal(folder.resources.find(file => file.id === fileId).name, 'bark.png')
    assert.equal((await server.request(assetRoute + '/related-document?path=../other-library/bark.png')).status, 404)
    await writeFile(join(library, 'paint', 'Oak.mtl'), 'newmtl Paint\nmap_Kd replaced.png\n')
    const changedMaterial = await (await server.request(assetRoute + '/related')).json()
    const staleTexture = changedMaterial.members.find(part => part.path === 'paint/bark.png')
    assert.deepEqual([staleTexture.status, staleTexture.assetId], ['changed', undefined])
    await writeFile(join(library, 'paint', 'bark.png'), Buffer.concat([fixtureTexture, Buffer.from([0])]))
    const changed = await (await server.request(assetRoute + '/related')).json()
    assert.equal(changed.members.find(part => part.path === 'paint/bark.png').status, 'changed')
    await writeFile(join(library, 'Oak.obj'), mesh + '# changed\n')
    assert.equal((await server.request(assetRoute + '/related')).status, 409)
  } finally { await server.close() }
})

test('dependency tree keeps shared and cyclic links visible without expanding a node twice', () => {
  const paths = ['model', 'materialA', 'materialB', 'texture', 'variant', 'buffer']
  const [asset, ...members] = paths.map(path => ({ path }))
  const edges = [
    ['model', 'materialA'], ['model', 'materialB'], ['materialA', 'texture'],
    ['materialB', 'texture'], ['materialB', 'model'], ['variant', 'buffer'], ['unknown', 'variant'],
  ].map(([from, to]) => ({ from, to, evidence: 'package-link' }))
  const { primary, other } = relationTree({ asset, members, edges })
  const [first, second] = primary.children
  assert.equal(first.children[0].item.path, 'texture')
  assert.equal(first.children[0].shared, false)
  assert.deepEqual(second.children.map(child => [child.item.path, child.shared, child.children.length]),
    [['texture', true, 0], ['model', true, 0]])
  assert.deepEqual(other.map(branch => [branch.item.path, branch.children[0].item.path]), [['variant', 'buffer']])
})
