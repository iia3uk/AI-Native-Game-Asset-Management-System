import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function verifyAutomation(webContents, waitFor, screenshot) {
  await webContents.executeJavaScript("document.querySelector('#index-automation').open = true")
  await waitFor("!document.querySelector('#index-automation [data-rule]').hidden")
  await webContents.executeJavaScript(`{
    document.querySelector('#index-metadata').elements.note.value = 'Draft during automation'
    const form = document.querySelector('#index-automation [data-rule]')
    form.elements.enabled.checked = true
    form.elements.trigger.value = 'interval'
    form.elements.previews.checked = false
    form.elements.trigger.dispatchEvent(new Event('input', { bubbles: true }))
    form.requestSubmit()
  }`)
  await waitFor("document.querySelector('#index-automation [data-progress]').textContent === 'Завершено'")
  await waitFor("document.querySelector('#index-automation [data-report]').textContent.includes('Группы дубликатов')")
  assert.equal(await webContents.executeJavaScript("document.querySelector('#index-metadata').elements.note.value"),
    'Draft during automation')
  assert.match(await webContents.executeJavaScript("document.querySelector('#index-automation [data-status]').textContent"),
    /Следующий запуск/)
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await webContents.executeJavaScript(`document.querySelector('#index-automation').scrollIntoView({ block: 'start' })
      new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`)
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  await webContents.executeJavaScript(`{
    const form = document.querySelector('#index-automation [data-rule]')
    form.elements.enabled.checked = false
    form.elements.enabled.dispatchEvent(new Event('input', { bubbles: true }))
    form.requestSubmit()
  }`)
  await waitFor("!document.querySelector('#index-automation [data-start]').disabled && document.querySelector('#index-automation [data-status]').textContent === ''")
  await webContents.executeJavaScript("document.querySelector('#index-automation').open = false")
  console.log('Desktop automation: saved a scheduled rule, ran the initial scan and displayed its report.')
}
