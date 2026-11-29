import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dialog, shell } from 'electron'

export async function verifySystemSettings(webContents, waitFor, screenshot) {
  await webContents.executeJavaScript("document.querySelector('#system-mode').click()")
  await waitFor("document.querySelector('#system-providers [data-effective]').textContent.trim()")
  const field = 'document.querySelector("#system-providers [data-provider=embedding]")'
  if (!await webContents.executeJavaScript(field + '.disabled')) {
    await webContents.executeJavaScript(`{
      const provider = ${field}
      provider.querySelector('[type=checkbox]').click()
      provider.querySelector('[data-config=url]').value = 'http://127.0.0.1:34/v1'
      provider.querySelector('[data-config=model]').value = 'smoke-profile-model'
      document.querySelector('#system-providers').requestSubmit()
    }`)
    await waitFor(field + '.querySelector("[data-effective]").textContent.includes("smoke-profile-model")')
    await webContents.executeJavaScript(`
      document.querySelector('#system-close').click()
      document.querySelector('#system-mode').click()
    `)
    await waitFor(field + '.querySelector("[data-config=model]").value === "smoke-profile-model" && !' + field + '.disabled')
  }
  await webContents.executeJavaScript(`{
    const language = document.querySelector('#system-language')
    language.value = 'en'
    language.dispatchEvent(new Event('change'))
    document.querySelector('#system-dialog [data-pane=diagnostics]').click()
  }`)
  await waitFor("!document.querySelector('#system-diagnostics [data-label=checkIndex]').disabled")
  await webContents.executeJavaScript("document.querySelector('#system-diagnostics [data-label=checkIndex]').click()")
  await waitFor("document.querySelector('#system-diagnostics [data-result]').textContent.includes('Check passed')")
  assert.match(await webContents.executeJavaScript("document.querySelector('#system-diagnostics dl').textContent"), /SQLite index.*Unity decoder.*Unreal decoder/)
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  await webContents.executeJavaScript("document.querySelector('#system-diagnostics [data-label=backup]').click()")
  await waitFor("document.querySelector('#system-diagnostics [data-result]').textContent.includes('Backup saved')")
  await webContents.executeJavaScript("document.querySelector('#system-dialog [data-pane=engines]').click()")
  await waitFor("document.querySelectorAll('#system-engine-list li').length >= 3")
  const extension = "document.querySelector('#system-defold-extension')"
  assert.equal(await webContents.executeJavaScript(extension + ".textContent"), 'Show Defold extension')
  const connect = "document.querySelector('#system-defold-builders [data-builder=connect]')"
  const clear = "document.querySelector('#system-defold-builders [data-builder=clear]')"
  assert.equal(await webContents.executeJavaScript(connect + '.textContent'), 'Connect installed Defold…')
  const openDialog = dialog.showOpenDialog
  const editor = process.env.ASSET_VIEWER_SMOKE_DEFOLD_EDITOR
  let approved = false
  try {
    dialog.showOpenDialog = async (_window, options) => {
      assert.equal(options.title, 'Select a trusted Defold installation')
      assert.deepEqual(options.properties, ['openFile'])
      approved = true
      return editor ? { canceled: false, filePaths: [editor] } : { canceled: true, filePaths: [] }
    }
    await webContents.executeJavaScript(connect + '.click()')
    await waitFor('!' + connect + '.disabled')
    assert.equal(approved, true)
    if (editor) {
      assert.equal(await webContents.executeJavaScript(clear + '.hidden'), false)
      assert.match(await webContents.executeJavaScript("document.querySelector('#system-defold-builders ul').textContent"), /Bob \d+\.\d+\.\d+/)
      await webContents.executeJavaScript(clear + '.click()')
      await waitFor(clear + '.hidden')
      console.log('Desktop settings: connected and disconnected a real installed Defold builder through the native picker.')
    }
  } finally {
    dialog.showOpenDialog = openDialog
  }
  if (process.platform === 'win32') await verifyUnrealEditor(webContents, waitFor)
  const showItemInFolder = shell.showItemInFolder
  let shown
  try {
    shell.showItemInFolder = path => { shown = path }
    await webContents.executeJavaScript(extension + '.click()')
    await waitFor('!' + extension + '.disabled')
    assert.equal(shown, fileURLToPath(new URL('../../integrations/defold/asset_viewer.editor_script', import.meta.url)))
  } finally {
    shell.showItemInFolder = showItemInFolder
  }
  await webContents.executeJavaScript("document.querySelector('#system-close').click()")
  console.log('Desktop settings: opened diagnostics, checked and backed up the index, and displayed engine inventory.')
}

async function verifyUnrealEditor(webContents, waitFor) {
  const choose = "document.querySelector('#system-unreal-editor [data-unreal=choose]')"
  const clear = "document.querySelector('#system-unreal-editor [data-unreal=clear]')"
  const path = "document.querySelector('#system-unreal-editor [data-unreal-path]')"
  const editor = process.env.ASSET_VIEWER_SMOKE_UNREAL_EDITOR
  const show = dialog.showOpenDialog
  let prompted = false
  try {
    let selection = () => editor ? { canceled: false, filePaths: [editor] } : { canceled: true, filePaths: [] }
    dialog.showOpenDialog = async (_window, options) => {
      assert.equal(options.title, 'Choose Unreal Editor')
      assert.deepEqual(options.properties, ['openFile'])
      assert.deepEqual(options.filters[0].extensions, ['exe'])
      prompted = true
      return selection()
    }
    assert.equal(await webContents.executeJavaScript(choose + '.textContent'), 'Choose Unreal Editor file…')
    await webContents.executeJavaScript(choose + '.click()')
    await waitFor('!' + choose + '.disabled')
    assert.equal(prompted, true)
    if (editor) await waitFor('!' + clear + '.hidden && ' + path + '.textContent.endsWith("UnrealEditor.exe")')
    selection = () => ({ canceled: false, filePaths: [process.execPath] })
    await webContents.executeJavaScript(choose + '.click()')
    await waitFor("document.querySelector('#system-unreal-editor [role=status]').textContent.includes('Choose UnrealEditor.exe')")
    if (editor) {
      assert.equal(await webContents.executeJavaScript(clear + '.hidden'), false)
      await webContents.executeJavaScript(clear + '.click()')
      await waitFor(clear + '.hidden')
    }
    console.log('Desktop settings: verified Unreal executable selection and rejected an unrelated executable.')
  } finally {
    dialog.showOpenDialog = show
  }
}
