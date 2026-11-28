import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function verifyEmbeddings(webContents, waitFor, screenshot) {
  await webContents.executeJavaScript(`{
    const mode = document.querySelector('#index-search-mode')
    mode.value = 'semantic'
    mode.dispatchEvent(new Event('change'))
  }`)
  await waitFor("!document.querySelector('#index-semantic').hidden && !document.querySelector('#index-semantic-build').disabled")
  await waitFor("document.querySelector('#index-semantic-status').textContent.includes('В индексе 0 из 10')")
  await webContents.executeJavaScript("document.querySelector('#index-semantic-build').click()")
  await waitFor("document.querySelector('#index-semantic-status').textContent.includes('Индексация завершена.')")
  assert.match(await webContents.executeJavaScript("document.querySelector('#index-semantic-status').textContent"), /10 из 10/)
  await webContents.executeJavaScript(`{
    document.querySelector('#index-kind').value = 'model'
    document.querySelector('#index-search').value = 'An evergreen conifer with needles for a snowy mountainside'
    document.querySelector('#index-query').requestSubmit()
  }`)
  await waitFor("document.querySelector('#index-semantic-status').textContent.includes('Ранжирование по embeddings и тексту.')")
  await waitFor("document.querySelector('#index-results button')?.textContent.startsWith('pine-tree.glb')")
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  await webContents.executeJavaScript(`{
    document.querySelector('#index-kind').value = ''
    document.querySelector('#index-search').value = ''
    const mode = document.querySelector('#index-search-mode')
    mode.value = 'text'
    mode.dispatchEvent(new Event('change'))
  }`)
  await waitFor("document.querySelector('#index-results').getAttribute('aria-busy') === 'false'")
  console.log('Desktop embeddings: indexed 10 fixture files and ranked pine-tree.glb first.')
}
