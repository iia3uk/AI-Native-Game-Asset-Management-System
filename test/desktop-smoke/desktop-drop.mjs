import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setImporterLanguage } from './importer-language.mjs'

export async function dragPaths(webContents, files, selector, target) {
  const coordinates = await webContents.executeJavaScript(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)})
    node.scrollIntoView({ block: 'center' })
    const box = node.getBoundingClientRect()
    return { x: Math.floor(box.left + box.width / 2), y: Math.floor(box.top + box.height / 2) }
  })()`)
  const debuggerSession = webContents.debugger
  debuggerSession.attach('1.3')
  const data = { items: [], files, dragOperationsMask: 1 }
  try {
    await debuggerSession.sendCommand('Input.dispatchDragEvent', { type: 'dragEnter', ...coordinates, data })
    await debuggerSession.sendCommand('Input.dispatchDragEvent', { type: 'dragOver', ...coordinates, data })
    assert.equal(await webContents.executeJavaScript("document.querySelector('.desktop-drop-over')?.dataset.dropTarget"), target)
    await debuggerSession.sendCommand('Input.dispatchDragEvent', { type: 'drop', ...coordinates, data })
  } finally {
    debuggerSession.detach()
  }
}

export async function verifyLibraryDrop(webContents, waitFor, fixtures) {
  const evaluate = source => webContents.executeJavaScript(source)
  const source = join(fixtures, 'Architecture', 'woodland-cabin.glb')
  await dragPaths(webContents, [fixtures], '#open-folder', 'local')
  await waitFor("document.querySelector('#folder-dialog').open && document.querySelector('#folder-path').value === " + JSON.stringify(fixtures))
  await evaluate("document.querySelector('#folder-cancel').click()")

  const destination = join(dirname(fixtures), 'drop-destination')
  await mkdir(destination)
  await dragPaths(webContents, [fixtures], '#package-process-folder-quick', 'quick')
  await waitFor("document.querySelector('#index-dialog').open && document.querySelector('#package-source-cleanup').open && " +
    "document.querySelector('#index-results').getAttribute('aria-busy') === 'false' && " +
    "document.querySelector('#package-process-source').value === " + JSON.stringify(fixtures))
  await dragPaths(webContents, [destination], '#package-process-destination', 'destination')
  assert.equal(await evaluate("document.querySelector('#package-process-destination').value"), destination)
  assert.equal(await evaluate("document.querySelector('#package-process-shared').checked"), true)
  assert.equal(await evaluate("fetch('/api/index/folder-run').then(response => response.json()).then(body => body.run)"), null)
  await evaluate("document.querySelector('#index-close').click()")

  await dragPaths(webContents, [fixtures], '.inspection-head', 'catalog')
  await waitFor("document.querySelector('#index-dialog').open && !document.querySelector('#index-connect button:not([type])').disabled")
  assert.equal(await evaluate("document.querySelector('#index-root').value"), fixtures)
  assert.equal(await evaluate("fetch('/api/index/libraries').then(response => response.json()).then(body => body.libraries.length)"), 0)
  await dragPaths(webContents, [source], '#index-root', 'library')
  await waitFor("document.querySelector('#index-dialog [data-drop-feedback]').textContent === 'Перетащите сюда одну папку.'")
  assert.equal(await evaluate("document.querySelector('#index-root').value"), fixtures)
  await evaluate("document.querySelector('#index-connect').requestSubmit()")
  console.log('Desktop file drops: staged a local folder, conversion paths and a library. Rejected a file in the folder field.')
}

export async function verifyPackageDrop(webContents, waitFor, packagePath, screenshot) {
  const evaluate = source => webContents.executeJavaScript(source)
  const other = join(dirname(packagePath), 'unsupported-drop.txt')
  await writeFile(other, 'This file is not a package.')
  await evaluate("document.querySelector('#package-source-cleanup').open = false; document.querySelector('#index-close').click()")
  await dragPaths(webContents, [packagePath, other], '.inspection-head', 'catalog')
  await waitFor("document.querySelector('#package-importer').open && document.querySelector('#package-drop-count').textContent === 'К анализу · 2'")
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('#package-drop-list li'), item => item.textContent)"),
    [packagePath, other])
  assert.equal(await evaluate("document.querySelector('#package-plans').childElementCount"), 0)
  assert.equal(await evaluate("fetch('/api/index/jobs?type=package-import').then(response => response.json()).then(body => body.jobs.length)"), 0)
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await evaluate("document.querySelector('#package-form').scrollIntoView({ block: 'center' })")
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  await setImporterLanguage(webContents, 'en')
  assert.equal(await evaluate("document.querySelector('#package-drop-count').textContent"), 'Ready to inspect · 2')
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('#package-drop-list li'), item => item.textContent)"),
    [packagePath, other])
  await evaluate("document.querySelector('#package-form').requestSubmit()")
  await waitFor("document.querySelector('#package-plans summary')?.textContent.includes('Smoke.unitypackage · 7 records')")
  await waitFor("document.querySelector('#package-plans').textContent.includes('unsupported-drop.txt · Choose a Unity package')")
  assert.equal(await evaluate("document.querySelector('#package-drop-review').hidden"), true)
  await evaluate("document.querySelector('#package-plans details').open = true")
  await setImporterLanguage(webContents, 'ru')
  assert.equal(await evaluate("document.querySelector('#package-plans details').open"), true)
  assert.match(await evaluate("document.querySelector('#package-plans').textContent"), /unsupported-drop\.txt · Ожидается Unity Package/)
  await evaluate("document.querySelector('#package-plans details').open = false")
  console.log('Desktop package drops: reviewed two native paths, analyzed only after confirmation and reported the unsupported file.')
}
