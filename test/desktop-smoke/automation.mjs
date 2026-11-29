import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rmdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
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
  const panel = "document.querySelector('#index-automation')"
  const chosenRun = panel + ".querySelector('[data-runs]').value"
  const setLanguage = locale => webContents.executeJavaScript(`{
    const language = document.querySelector('#index-language')
    language.value = ${JSON.stringify(locale)}
    language.dispatchEvent(new Event('change'))
  }`)
  const presetNotice = panel + ".querySelector('[data-preset] p').textContent"
  await webContents.executeJavaScript("document.querySelector('#index-automation').open = true")
  await waitFor("!document.querySelector('#index-automation [data-rule]').hidden")
  const editor = panel + ".querySelector('[name=unityEditorVersion]')"
  assert.equal(await webContents.executeJavaScript(editor + '.disabled'), true)
  const installedVersion = await webContents.executeJavaScript(`fetch('/api/index/engines').then(r => r.json())
    .then(result => result.unity.find(value => /^6000\\.\\d+\\.\\d+[fp]\\d+(?:c\\d+)?$/.test(value.version))?.version ?? '')`)
  if (installedVersion) {
    await waitFor(`[...${editor}.options].some(option => option.value === ${JSON.stringify(installedVersion)})`)
    await webContents.executeJavaScript(`{
      const format = ${panel}.querySelector('[name=format][value=unitypackage]')
      format.checked = true
      format.dispatchEvent(new Event('input', { bubbles: true }))
      ${editor}.value = ${JSON.stringify(installedVersion)}
      ${editor}.dispatchEvent(new Event('input', { bubbles: true }))
    }`)
    assert.equal(await webContents.executeJavaScript(editor + '.disabled'), false)
  }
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
  assert.equal(preset.settings.unityEditorVersion, undefined)
  assert.deepEqual(preset.settings.assetFilter, { category: 'Лес', tag: 'проверено', review: 'candidate' })
  await webContents.executeJavaScript(`{
    const form = document.querySelector('#index-automation [data-rule]')
    form.elements.enabled.checked = false
    form.elements.assetCategory.value = 'Другая'
    form.elements.enabled.dispatchEvent(new Event('input', { bubbles: true }))
    form.requestSubmit()
  }`)
  await waitFor("!document.querySelector('#index-automation [data-start]').disabled && document.querySelector('#index-automation [data-status]').textContent === ''")
  const runId = await webContents.executeJavaScript(chosenRun)
  await webContents.executeJavaScript(`${panel}.querySelector('[data-job-panel]').open = true`)
  await waitFor(panel + ".querySelector('[data-jobs]').textContent.includes('Индексация')")
  await setLanguage('en')
  assert.equal(await webContents.executeJavaScript(chosenRun), runId)
  assert.deepEqual(await webContents.executeJavaScript(`[
    ${panel}.lang,
    ${panel}.querySelector('summary').textContent,
    ${panel}.querySelector('[data-progress]').textContent,
    document.querySelector('#overview-language').value,
    document.querySelector('#queue-language').value,
    document.querySelector('#system-language').value,
    document.querySelector('#assistant-language').value
  ]`), ['en', 'Automation', 'Completed', 'en', 'en', 'en', 'en'])
  assert.match(await webContents.executeJavaScript(panel + ".querySelector('[data-report]').textContent"), /Duplicate groups/)
  assert.match(await webContents.executeJavaScript(panel + ".querySelector('[data-jobs]').textContent"), /Index scan.*Completed/)
  assert.equal(await webContents.executeJavaScript(panel + ".querySelector('[data-label=defoldDestination]').textContent"),
    'Defold auto-export folder')
  assert.equal(await webContents.executeJavaScript(panel + ".querySelector('[name=defoldDestination]').value"), '')
  assert.equal(await webContents.executeJavaScript(panel + ".querySelector('[data-label=unityEditor]').textContent"), 'Unity for .unitypackage')
  assert.deepEqual(await webContents.executeJavaScript(`[${editor}.value, ${editor}.disabled]`), [installedVersion, true])
  const invalid = join(dirname(path), 'invalid-workflow-preset.json')
  await writeFile(invalid, JSON.stringify({ ...preset, version: 2 }))
  await loadPreset(webContents, invalid)
  await waitFor(presetNotice + " === 'Choose a version 1 workflow preset.'")
  await setLanguage('ru')
  assert.equal(await webContents.executeJavaScript(presetNotice), 'Выберите файл настроек сценария версии 1.')
  await setLanguage('en')
  await loadPreset(webContents, path)
  await waitFor(presetNotice + ".includes('Preset loaded into the draft')")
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
  assert.equal((await webContents.executeJavaScript(saved)).unityEditorVersion ?? '', installedVersion)
  assert.equal(await webContents.executeJavaScript(presetNotice), '')
  await verifyDefoldProfile(webContents, waitFor, panel, saved, setLanguage, screenshot)
  await setLanguage('ru')
  await webContents.executeJavaScript(`
    ${panel}.querySelector('[data-job-panel]').open = false
    ${panel}.open = false
  `)
  console.log('Desktop automation: ran a filtered rule, translated its report and jobs, and validated and saved a preset in English.')
}

async function verifyDefoldProfile(webContents, waitFor, panel, saved, setLanguage, screenshot) {
  const destination = await mkdtemp(join(tmpdir(), 'asset-viewer-workflow-profile-'))
  try {
    const { project } = await webContents.executeJavaScript(`fetch('/api/index/projects', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Web sample', engine: 'defold', platform: 'HTML5', limits: { maxTriangles: 250 } }),
    }).then(response => response.json())`)
    assert.ok(project)
    const picker = panel + ".querySelector('[name=defoldProfileProject]')"
    await webContents.executeJavaScript(`${panel}.open = false
      new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`)
    await webContents.executeJavaScript(`${panel}.open = true; true`)
    await waitFor(`[...${picker}.options].some(option => option.value === ${JSON.stringify(project.id)})`)
    await webContents.executeJavaScript(`{
      const form = ${panel}.querySelector('[data-rule]')
      form.elements.imports.checked = true
      form.querySelector('[name=format][value="unreal-content"]').checked = true
      form.elements.defoldDestination.value = ${JSON.stringify(destination)}
      form.elements.defoldDestination.dispatchEvent(new Event('input', { bubbles: true }))
      form.elements.defoldProfileProject.value = ${JSON.stringify(project.id)}
      form.elements.defoldProfileProject.dispatchEvent(new Event('input', { bubbles: true }))
      form.requestSubmit()
    }`)
    const hint = panel + ".querySelector('[data-defold-profile-saved]')"
    await waitFor(`${hint}.textContent.includes('Profile revision 1 · up to 250 triangles')`)
    const note = panel + ".querySelector('[data-unreal-content-note]')"
    assert.equal(await webContents.executeJavaScript(`${note}.hidden`), false)
    assert.match(await webContents.executeJavaScript(`${note}.textContent`), /one Unreal resource set/)
    await setLanguage('ru')
    assert.equal(await webContents.executeJavaScript(`${picker}.value`), project.id)
    assert.match(await webContents.executeJavaScript(`${hint}.textContent`), /Редакция профиля 1 · до 250 треугольников/)
    const stored = await webContents.executeJavaScript(saved)
    assert.equal(stored.defoldProfile.id, project.id)
    assert.equal(stored.defoldProfile.limits.maxTriangles, 250)
    assert.equal(stored.settings.defoldProfile, undefined)
    assert.ok(stored.settings.formats.includes('unreal-content'))
    if (screenshot) {
      await mkdir(dirname(screenshot), { recursive: true })
      await webContents.executeJavaScript(`${note}.closest('fieldset').scrollIntoView({ block: 'start' })
        new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`)
      await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
    }
    console.log('Desktop automation: selected and saved the HTML5 project profile and switched its language.')
  } finally {
    await rmdir(destination)
  }
}
