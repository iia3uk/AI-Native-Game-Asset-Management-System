import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function verifyDependencyGraph(webContents, waitFor, screenshot) {
  const execute = script => webContents.executeJavaScript(script)
  const panel = "document.querySelector('#index-relations')"
  const graph = "document.querySelector('#index-relations [data-graph]')"
  const cardReady = name => "document.querySelector('#index-name').textContent === " + JSON.stringify(name) +
    " && document.querySelector('#index-results').getAttribute('aria-busy') === 'false'"
  const select = name => execute(`Array.from(document.querySelectorAll('#index-results button'))
    .find(button => button.firstChild.textContent === ${JSON.stringify(name)}).click()`)
  await select('pennant.obj')
  await waitFor(cardReady('pennant.obj'))
  await execute(panel + ".querySelector('summary').click()")
  const texture = `${graph}.querySelector('[data-path="Props/pennant.mtl"] > ul > [data-path="Props/pennant.svg"]')`
  await waitFor("Boolean(" + texture + ")")
  assert.equal(await execute(texture + ".dataset.evidence"), 'file-reference')
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await execute(panel + ".scrollIntoView({ block: 'center' })")
    await execute('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  const language = "document.querySelector('#index-language')"
  await execute(`{
    const language = ${language}
    language.value = 'en'
    language.dispatchEvent(new Event('change'))
  }`)
  assert.equal(await execute(graph + ".getAttribute('aria-label')"), 'Dependency graph')
  assert.equal(await execute(texture + ".querySelector('.relation-role').textContent"), 'Texture')
  await execute(texture + ".querySelector('button').click()")
  await waitFor(cardReady('pennant.svg') + " && " + panel + ".open")
  const back = panel + ".querySelector('[data-back]')"
  assert.equal(await execute(back + '.textContent'), 'Back to pennant.obj')
  await execute(back + '.click()')
  await waitFor(cardReady('pennant.obj') + ' && Boolean(' + texture + ')')
  assert.equal(await execute(back + '.hidden'), true)

  await select('missing-texture.obj')
  await waitFor(cardReady('missing-texture.obj'))
  assert.equal(await execute(panel + '.open'), false)
  await execute(panel + ".querySelector('summary').click()")
  const missing = `${graph}.querySelector('[data-path="Test cases/missing-texture.mtl"] > ul > [data-path="Test cases/absent.png"]')`
  await waitFor('Boolean(' + missing + ')')
  assert.equal(await execute(missing + ".querySelector('.relation-state').textContent"), 'Missing file')
  assert.equal(await execute(missing + ".querySelector('button') === null"), true)
  await execute(`{
    const language = ${language}
    language.value = 'ru'
    language.dispatchEvent(new Event('change'))
  }`)
  console.log('Desktop dependencies: followed a material link to a texture, returned to the source and identified a missing texture in English.')
}
