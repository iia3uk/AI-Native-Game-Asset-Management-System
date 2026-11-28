import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

async function savePreset(webContents) {
  const path = join(process.env.ASSET_VIEWER_DATA_DIR, 'automation-preset.json')
  let listener
  const finished = new Promise(resolve => {
    listener = (_event, item) => {
      item.setSavePath(path)
      item.once('done', (_done, status) => resolve(status))
    }
    webContents.session.once('will-download', listener)
  })
  try {
    await webContents.executeJavaScript("document.querySelector('#index-automation [data-download]').click()")
    assert.equal(await Promise.race([finished, delay(5000, 'timeout', { ref: false })]), 'completed')
    return path
  } finally {
    webContents.session.removeListener('will-download', listener)
  }
}

async function loadPreset(webContents, path) {
  const session = webContents.debugger
  session.attach('1.3')
  try {
    const { root } = await session.sendCommand('DOM.getDocument')
    const { nodeId } = await session.sendCommand('DOM.querySelector', { nodeId: root.nodeId,
      selector: '#index-automation [data-preset] input[type="file"]' })
    await session.sendCommand('DOM.setFileInputFiles', { nodeId, files: [path] })
  } finally {
    session.detach()
  }
}

export async function verifyAutomation(webContents, waitFor, screenshot) {
  await webContents.executeJavaScript("document.querySelector('#index-automation').open = true")
  await waitFor("!document.querySelector('#index-automation [data-rule]').hidden")
  await webContents.executeJavaScript(`{
    document.querySelector('#index-metadata').elements.note.value = 'Draft during automation'
    const form = document.querySelector('#index-automation [data-rule]')
    form.elements.enabled.checked = true
    form.elements.trigger.value = 'interval'
    form.elements.packageFolder.value = 'Imports/Selected'
    form.elements.maxPackageMiB.value = '12'
    form.elements.exportFormats.value = 'glb'
    form.elements.assetCategory.value = 'Лес'
    form.elements.assetTag.value = 'проверено'
    form.elements.assetReview.value = 'candidate'
    form.elements.imports.checked = false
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
  assert.deepEqual(await webContents.executeJavaScript(`(() => {
    const form = document.querySelector('#index-automation [data-rule]')
    return [form.elements.packageFolder.value, form.elements.maxPackageMiB.valueAsNumber, form.elements.exportFormats.value, form.elements.imports.checked]
  })()`), ['Imports/Selected', 12, 'glb', false])
  const path = await savePreset(webContents)
  const preset = JSON.parse(await readFile(path, 'utf8'))
  assert.deepEqual(Object.keys(preset), ['version', 'settings'])
  assert.deepEqual(preset.settings.assetFilter, { category: 'Лес', tag: 'проверено', review: 'candidate' })
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await webContents.executeJavaScript(`document.querySelector('#index-automation').scrollIntoView({ block: 'start' })
      new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`)
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  await webContents.executeJavaScript(`{
    const form = document.querySelector('#index-automation [data-rule]')
    form.elements.enabled.checked = false
    form.elements.assetCategory.value = 'Другая'
    form.elements.enabled.dispatchEvent(new Event('input', { bubbles: true }))
    form.requestSubmit()
  }`)
  await waitFor("!document.querySelector('#index-automation [data-start]').disabled && document.querySelector('#index-automation [data-status]').textContent === ''")
  await loadPreset(webContents, path)
  await waitFor("document.querySelector('#index-automation [data-preset] p').textContent.includes('Шаблон загружен')")
  assert.deepEqual(await webContents.executeJavaScript(`(() => {
    const form = document.querySelector('#index-automation [data-rule]')
    return [form.elements.assetCategory.value, form.elements.assetTag.value, form.elements.assetReview.value,
      form.elements.enabled.checked, document.querySelector('#index-automation [data-start]').disabled]
  })()`), ['Лес', 'проверено', 'candidate', false, true])
  const saved = "fetch('/api/index/automation?library=' + document.querySelector('#index-library').value).then(response => response.json())"
  assert.equal((await webContents.executeJavaScript(saved)).settings.assetFilter.category, 'Другая')
  await webContents.executeJavaScript("document.querySelector('#index-automation [data-rule]').requestSubmit()")
  await waitFor("!document.querySelector('#index-automation [data-start]').disabled")
  assert.deepEqual((await webContents.executeJavaScript(saved)).settings.assetFilter, preset.settings.assetFilter)
  assert.equal(await webContents.executeJavaScript("document.querySelector('#index-automation [data-preset] p').textContent"), '')
  await webContents.executeJavaScript("document.querySelector('#index-automation').open = false")
  console.log('Desktop automation: ran a filtered rule, downloaded and reloaded its preset, and saved it without enabling the schedule.')
}
