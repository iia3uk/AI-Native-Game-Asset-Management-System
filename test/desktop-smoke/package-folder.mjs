import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fixtureModel, unityEntries, writeUnityFixture } from '../fixtures/unitypackage.mjs'
import { dragPaths } from './desktop-drop.mjs'
import { setLanguage } from './language.mjs'

export async function verifyPackageFolder(webContents, waitFor, root) {
  const nested = join(root, 'nested')
  await mkdir(nested, { recursive: true })
  const entries = unityEntries('d'.repeat(32), 'Assets/folder-smoke.obj', fixtureModel)
  await Promise.all(Array.from({ length: 17 }, (_, index) =>
    writeUnityFixture(join(nested, 'folder-' + String(index).padStart(2, '0') + '.data'), entries)))

  await webContents.executeJavaScript(`{
    document.querySelector('#index-mode').click()
    document.querySelector('#package-importer').open = true
    document.querySelector('#package-folder-form').closest('details').open = true
  }`)
  await setLanguage(webContents, 'en')
  await dragPaths(webContents, [root], '#package-folder-path', 'package-search')
  assert.equal(await webContents.executeJavaScript("document.querySelector('#package-folder-path').value"), root)
  assert.equal(await webContents.executeJavaScript("document.querySelector('#package-folder-results').childElementCount"), 0)
  await webContents.executeJavaScript("document.querySelector('#package-folder-form').requestSubmit()")
  await waitFor("document.querySelector('#package-folder-page').textContent === '1–16 of 17'")
  const checkbox = "document.querySelector('#package-folder-results input')"
  await webContents.executeJavaScript(checkbox + '.click()')
  await setLanguage(webContents, 'ru')
  assert.equal(await webContents.executeJavaScript(checkbox + '.checked'), false)
  assert.equal(await webContents.executeJavaScript("document.querySelector('#package-folder-page').textContent"), '1–16 из 17')
  await setLanguage(webContents, 'en')
  await webContents.executeJavaScript("document.querySelector('#package-folder-next').click()")
  await waitFor("document.querySelector('#package-folder-page').textContent === '17–17 of 17'")
  await webContents.executeJavaScript("document.querySelector('#package-folder-inspect').click()")
  await waitFor("document.querySelector('#package-plans summary')?.textContent.includes('nested/folder-16.data')")
  assert.equal(await webContents.executeJavaScript("document.querySelectorAll('#package-plans li.index-analysis').length"), 1)
  const glbWasChecked = await webContents.executeJavaScript("document.querySelector('#package-export-glb').checked")
  await webContents.executeJavaScript(`{
    const mode = document.querySelector('#package-engine-mode')
    mode.value = 'engineless'
    mode.dispatchEvent(new Event('change'))
    document.querySelector('#package-export-glb').checked = false
    document.querySelector('#package-plans button').click()
  }`)
  await waitFor(`Array.from(document.querySelectorAll('#package-jobs > li > p'))
    .some(row => row.textContent.includes('folder-16.data') && row.textContent.includes('Indexed'))`)
  await webContents.executeJavaScript("document.querySelector('#package-export-glb').checked = " + glbWasChecked)
  await setLanguage(webContents, 'ru')
}
