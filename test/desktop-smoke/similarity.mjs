import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function verifySimilarity(webContents, waitFor, screenshot) {
  await webContents.executeJavaScript(`{
    document.querySelector('#index-duplicates').open = true
    const mode = document.querySelector('#index-duplicates-mode')
    mode.value = 'geometry'
    mode.dispatchEvent(new Event('change'))
  }`)
  await waitFor("!document.querySelector('#index-duplicates-build').disabled")
  await webContents.executeJavaScript("document.querySelector('#index-duplicates-build').click()")
  await waitFor("document.querySelector('#index-duplicates-status').textContent.includes('Подготовлено 6 из 7')")
  await waitFor("document.querySelector('#index-duplicates-groups').textContent.includes('different-name.glb')")
  await webContents.executeJavaScript(`Array.from(document.querySelectorAll('#index-duplicates-groups summary'))
    .find(summary => summary.textContent.includes('different-name.glb')).click()`)
  await waitFor("Array.from(document.querySelectorAll('#index-duplicates-groups li li button')).some(button => button.textContent.startsWith('different-name.glb'))")
  assert.equal(await webContents.executeJavaScript(`Array.from(document.querySelectorAll('#index-duplicates-groups li li button'))
    .some(button => button.textContent.startsWith('granite-boulders.glb'))`), true)
  await webContents.executeJavaScript(`Array.from(document.querySelectorAll('#index-duplicates-groups li li button'))
    .find(button => button.textContent.startsWith('granite-boulders.glb')).click()`)
  await waitFor("document.querySelector('#index-name').textContent === 'granite-boulders.glb'")
  await webContents.executeJavaScript("document.querySelector('#index-similar').open = true")
  await waitFor("document.querySelector('#index-similar ul').textContent.includes('different-name.glb')")
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await webContents.executeJavaScript(`document.querySelector('#index-similar').scrollIntoView({ block: 'center' })
      new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`)
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  await webContents.executeJavaScript(`{
    document.querySelector('#index-duplicates').open = false
    document.querySelector('#index-similar').open = false
    Array.from(document.querySelectorAll('#index-results button'))
      .find(button => button.textContent.startsWith('woodland-cabin.glb')).click()
  }`)
  await waitFor("document.querySelector('#index-name').textContent === 'woodland-cabin.glb' && document.querySelector('#index-results').getAttribute('aria-busy') === 'false'")
  console.log('Desktop similarity: prepared library and opened a geometry match and related asset.')
}
