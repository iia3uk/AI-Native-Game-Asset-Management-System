import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fixtureTexture, ids } from '../fixtures/unitypackage.mjs'
import { setImporterLanguage } from './importer-language.mjs'

export async function verifyPackageExport(webContents, waitFor, screenshot) {
  const destination = await mkdtemp(join(tmpdir(), 'asset-viewer-export-smoke-'))
  const panel = "document.querySelector('#package-jobs .package-export')"
  const click = label => webContents.executeJavaScript(
    `Array.from(${panel}.querySelectorAll('button')).find(button => button.textContent === ${JSON.stringify(label)}).click()`)
  const status = panel + ".querySelector('[role=status]').textContent"
  try {
    await webContents.executeJavaScript(`{
      const job = Array.from(document.querySelector('#package-jobs').children).find(node => node.textContent.includes('Smoke.unitypackage'))
      const resource = [...job.querySelectorAll('li')].find(node => node.firstChild?.textContent.includes('fixture.mat'))
      resource.querySelector('button').click()
      const input = job.querySelector('.package-export input')
      input.value = ${JSON.stringify(destination)}
      input.dispatchEvent(new Event('input'))
    }`)
    await click('Составить план')
    await waitFor(status + ".includes('Файлов: ') && " + status + ".includes('Неразрешённых зависимостей')")
    assert.deepEqual(await readdir(destination), [])
    const edit = script => webContents.executeJavaScript(script)
    await edit(panel + ".querySelector('input').focus()")
    await edit(panel + ".querySelector('details').open = true")
    const planPaths = await edit("Array.from(" + panel + ".querySelectorAll('li'), row => row.textContent)")
    await setImporterLanguage(webContents, 'en')
    assert.equal(await edit(panel + ".querySelector('input') === document.activeElement"), true)
    assert.equal(await edit(panel + ".querySelector('input').value"), destination)
    assert.equal(await edit(panel + ".querySelector('details').open"), true)
    assert.deepEqual(await edit("Array.from(" + panel + ".querySelectorAll('li'), row => row.textContent)"), planPaths)
    assert.match(await edit(status), /^Files: .*Unresolved dependencies:/)
    assert.match(await edit("document.querySelector('#package-jobs').textContent"), /Import report.*Requested Unity version unavailable/)
    assert.match(await edit("document.querySelector('#package-jobs').textContent"), /Prepare Defold collection/)
    assert.deepEqual(await readdir(destination), [])
    if (screenshot) {
      await mkdir(dirname(screenshot), { recursive: true })
      await edit(panel + ".scrollIntoView({block:'center'})")
      await edit("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
      await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
    }
    await click('Export')
    await waitFor(status + ".startsWith('Export complete')")
    const selected = (await webContents.executeJavaScript(status)).split(' · ')[1]
    const manifest = JSON.parse(await readFile(join(selected, 'manifest.json'), 'utf8'))
    assert.equal(manifest.selection.asset, ids.material)
    assert.deepEqual(await readFile(join(selected, 'Source/Assets/Imported/albedo.png')), fixtureTexture)
    await setImporterLanguage(webContents, 'ru')
    assert.match(await webContents.executeJavaScript(status), /^Экспорт завершён/)
    await click('Выбрать весь пакет')
    await click('Составить план')
    await waitFor(status + ".includes('Файлов: ')")
    await click('Экспортировать')
    await waitFor(status + ".startsWith('Экспорт завершён')")
    const whole = (await webContents.executeJavaScript(status)).split(' · ')[1]
    assert.notEqual(whole, selected)
    const report = JSON.parse(await readFile(join(whole, 'manifest.json'), 'utf8'))
    assert.equal(report.assets.length, 7)
    assert.ok(report.assets.some(asset => asset.exports?.some(output => output.path?.endsWith('/smoke-cabin.glb'))))
    await edit("Array.from(document.querySelectorAll('#package-jobs button')).find(button => button.textContent === 'Подготовить коллекцию Defold').click()")
    await waitFor("document.querySelector('#projects-dialog').open && document.querySelector('#projects-form').elements.name.value === 'Smoke · Defold'")
    assert.equal(await edit("document.querySelector('#index-dialog').open"), false)
    assert.equal(await edit("document.querySelector('#projects-form').elements.engine.value"), 'defold')
    await edit("document.querySelector('#projects-close').click(); document.querySelector('#index-mode').click()")
    await waitFor("document.querySelector('#index-dialog').open && document.querySelector('#index-results').getAttribute('aria-busy') === 'false'")
  } finally {
    await rm(destination, { recursive: true, force: true })
  }
}
