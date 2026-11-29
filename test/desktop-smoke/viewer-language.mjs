import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { setLanguage } from './language.mjs'

export async function verifyViewerLanguage(webContents, waitFor, screenshot) {
  const evaluate = script => webContents.executeJavaScript(script)
  await evaluate([
    "document.querySelector('#stage-canvas canvas').dataset.languageCheck = 'kept'",
    "document.querySelector('#note').value = 'Draft for the selected asset'",
    "document.querySelector('#rotate').click()",
    "document.querySelector('#play').click()",
    "document.querySelector('#lighting').value = 'unlit'",
    "document.querySelector('#lighting').dispatchEvent(new Event('change'))",
  ].join('\n'))
  const selected = await evaluate("document.querySelector('#selected-name').textContent")
  await setLanguage(webContents, 'en')
  await waitFor("document.querySelector('#model-stats').textContent.includes('252 triangles')")
  assert.deepEqual(await evaluate([
    "[document.querySelector('#library-title').textContent,",
    "document.querySelector('#stage-canvas canvas').getAttribute('aria-label'),",
    "document.querySelector('#stage-canvas canvas').dataset.languageCheck,",
    "document.querySelector('#selected-name').textContent, document.querySelector('#note').value,",
    "document.querySelector('#rotate').getAttribute('aria-pressed'), document.querySelector('#play').textContent,",
    "document.querySelector('#play').getAttribute('aria-pressed'), document.querySelector('#lighting').value]",
  ].join('\n')), ['Demo library', 'Interactive 3D model', 'kept', selected, 'Draft for the selected asset', 'true', 'Pause', 'true', 'unlit'])
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  await setLanguage(webContents, 'ru')
  assert.equal(await evaluate("document.querySelector('#note').value"), 'Draft for the selected asset')
  assert.match(await evaluate("document.querySelector('#model-stats').textContent"), /252 треугольника/)
  await evaluate([
    "document.querySelector('#note').value = ''",
    "document.querySelector('#rotate').click()",
    "document.querySelector('#play').click()",
    "document.querySelector('#lighting').value = 'studio'",
    "document.querySelector('#lighting').dispatchEvent(new Event('change'))",
  ].join('\n'))
  console.log('Desktop viewer: language changed while the selected model, canvas, draft, lighting and animation stayed active.')
}
