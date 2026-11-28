import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function verifyVision(webContents, waitFor, screenshot) {
  const proof = process.env.ASSET_VIEWER_SMOKE_VISION === 'squeezenet-local'
  if (!proof && (process.env.ASSET_VIEWER_VISION_URL || process.env.ASSET_VIEWER_VISION_MODEL)) return
  await webContents.executeJavaScript("document.querySelector('#index-vision').open = true")
  if (proof) {
    await webContents.executeJavaScript(`{
      const language = document.querySelector('#index-vision-language')
      language.value = 'en'
      language.dispatchEvent(new Event('change'))
    }`)
    await waitFor("!document.querySelector('#index-vision-action').hidden && document.querySelector('#index-vision-action').textContent === 'Анализировать'")
    await webContents.executeJavaScript("document.querySelector('#index-vision-action').click()")
    await waitFor("!document.querySelector('#index-vision-report').hidden && document.querySelector('#index-vision [data-provenance]').textContent.includes('squeezenet-local')")
    assert.match(await webContents.executeJavaScript("document.querySelector('#index-vision [data-summary]').textContent"), /ImageNet/)
    if (screenshot) {
      await mkdir(dirname(screenshot), { recursive: true })
      await webContents.executeJavaScript(`new Promise(resolve => {
        document.querySelector('#index-vision').scrollIntoView({ block: 'center' })
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      })`)
      await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
    }
    console.log('Desktop vision: analyzed a verified preview with local SqueezeNet and displayed its saved report.')
    return
  } else {
    await waitFor("document.querySelector('#index-vision [role=status]').textContent.includes('Провайдер AI-анализа выключен')")
    assert.equal(await webContents.executeJavaScript("document.querySelector('#index-vision-action').hidden"), true)
  }
  await webContents.executeJavaScript("document.querySelector('#index-vision').open = false")
}

export async function verifyVisionAfterClear(webContents, waitFor) {
  if (process.env.ASSET_VIEWER_SMOKE_VISION !== 'squeezenet-local') return
  await waitFor("!document.querySelector('#index-vision-report').hidden && document.querySelector('#index-vision-action').textContent === 'Подготовить миниатюру'")
  await webContents.executeJavaScript("document.querySelector('#index-vision-action').click()")
  await waitFor("document.querySelector('#index-vision-action').textContent === 'Повторить анализ' && !document.querySelector('#index-thumbnail-image').hidden")
  await webContents.executeJavaScript("document.querySelector('#index-vision').open = false")
}
