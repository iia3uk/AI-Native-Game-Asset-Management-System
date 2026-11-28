import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { dialog } from 'electron'

async function selectDefoldBuild(webContents, waitFor) {
  const edit = code => webContents.executeJavaScript(code)
  const panel = "document.querySelector('#projects-defold')"
  const build = await edit(`fetch('/api/index/engines').then(response => response.json())
    .then(inventory => inventory.defold.find(item => item.version && item.engineSha) ?? null)`)
  await edit(panel + '.open = true; true')
  if (build) {
    const key = JSON.stringify(build.version + '@' + build.engineSha)
    await waitFor(`Array.from(${panel}.querySelector('[data-builds]').options).some(option => option.value === ${key})`)
    await edit(`{
      const select = ${panel}.querySelector('[data-builds]')
      select.value = ${key}
      select.dispatchEvent(new Event('change'))
    }`)
    const saved = await edit(`${panel}.querySelector('[name="defoldBuildSha"]').value`)
    assert.equal(saved, build.engineSha)
    assert.match(await edit(`${panel}.querySelector('[data-build-status]').textContent`), new RegExp(build.engineSha))
  }
  const screenshot = process.env.ASSET_VIEWER_SMOKE_DEFOLD_TARGET_SCREENSHOT
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await edit(`${panel}.scrollIntoView({ block: 'center' })
      new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`)
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  await edit(`{
    const version = ${panel}.querySelector('[name="defoldVersion"]')
    version.value = '1.14.1'
    version.dispatchEvent(new Event('input'))
  }`)
  assert.equal(await edit(`${panel}.querySelector('[name="defoldBuildSha"]').value`), '')
  await edit(panel + '.open = false; true')
}

export async function verifyGameProjects(webContents, waitFor, screenshot) {
  await webContents.executeJavaScript(`
    document.querySelector('#index-close').click()
    document.querySelector('#projects-mode').click()
  `)
  await waitFor("document.querySelector('#projects-dialog').open && !document.querySelector('#projects-new').disabled")
  await selectDefoldBuild(webContents, waitFor)
  await webContents.executeJavaScript(`{
    const form = document.querySelector('#projects-form')
    form.elements.name.value = 'Сосновое озеро'
    form.elements.genre.value = 'Рыбалка'
    form.elements.style.value = 'Стилизация'
    form.elements.platform.value = 'ПК'
    form.elements.brief.value = 'Рыбалка у озера в сосновом лесу. Нужны сосны и дома.'
    form.elements.maxTriangles.value = '5000'
    form.requestSubmit()
  }`)
  const list = "document.querySelector('#projects-results')"
  await waitFor(list + ".textContent.includes('woodland-cabin.glb') && " + list + ".textContent.includes('pine-tree.glb')")
  assert.equal(await webContents.executeJavaScript("document.querySelector('[name=defoldVersion]').value"), '1.14.1')
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  await webContents.executeJavaScript(`{
    const items = Array.from(${list}.querySelectorAll('li'))
    for (const name of ['woodland-cabin.glb', 'pine-tree.glb']) {
      items.find(item => item.querySelector('strong').textContent === name).querySelector('input').click()
    }
    document.querySelector('#projects-bulk').click()
  }`)
  await waitFor("document.querySelector('#projects-status').textContent === 'Добавлено 2'")
  await webContents.executeJavaScript("document.querySelector('#projects-collections-tab').click()")
  await waitFor("document.querySelector('#projects-results-status').textContent === 'В коллекции 2'")
  const output = join(process.env.ASSET_VIEWER_DATA_DIR, 'project-plan-smoke.json')
  let downloaded
  const download = new Promise(resolve => {
    downloaded = (_event, item) => {
      item.setSavePath(output)
      item.once('done', (_done, state) => resolve(state))
    }
    webContents.session.once('will-download', downloaded)
  })
  try {
    await webContents.executeJavaScript("document.querySelector('#projects-plan').click()")
    await waitFor("document.querySelector('#projects-status').textContent.includes('План страницы подготовлен')")
    assert.equal(await Promise.race([download, delay(3000, 'timeout', { ref: false })]), 'completed')
    const plan = JSON.parse(await readFile(output, 'utf8'))
    assert.equal(plan.project.engine, 'defold')
    assert.deepEqual(plan.assets.map(entry => entry.source.name).sort(), ['pine-tree.glb', 'woodland-cabin.glb'])
  } finally {
    webContents.session.removeListener('will-download', downloaded)
  }
  await verifyProjectHandoff(webContents, waitFor, process.env.ASSET_VIEWER_SMOKE_PROJECT_HANDOFF_SCREENSHOT)
  await webContents.executeJavaScript(`Array.from(${list}.querySelectorAll('li'))
    .find(item => item.querySelector('strong').textContent === 'woodland-cabin.glb').querySelector('button').click()`)
  await waitFor("document.querySelector('#index-dialog').open && document.querySelector('#index-name').textContent === 'woodland-cabin.glb' && document.querySelector('#index-results').getAttribute('aria-busy') === 'false'")
  console.log('Desktop projects: saved a project, selected two recommendations, downloaded a plan and opened the indexed card.')
}

async function verifyProjectHandoff(webContents, waitFor, screenshot) {
  const destination = await realpath(await mkdtemp(join(tmpdir(), 'asset-viewer-handoff-smoke-')))
  const showOpenDialog = dialog.showOpenDialog
  const panel = "document.querySelector('#projects-handoff')"
  const status = panel + ".querySelector('[data-status]').textContent"
  try {
    dialog.showOpenDialog = async (_window, options) => {
      assert.ok(options.properties.includes('openDirectory'))
      return { canceled: false, filePaths: [destination] }
    }
    await webContents.executeJavaScript(`{
      const panel = ${panel}
      panel.open = true
      const language = panel.querySelector('[data-language]')
      language.value = 'en'
      language.dispatchEvent(new Event('change'))
      panel.querySelector('[data-browse]').click()
    }`)
    await waitFor(panel + ".querySelector('input').value === " + JSON.stringify(destination))
    await webContents.executeJavaScript(panel + ".querySelector('form').requestSubmit()")
    await waitFor(status + ".includes('2 ready · 0 skipped · 2 files')")
    assert.deepEqual(await readdir(destination), [])
    await webContents.executeJavaScript(panel + ".querySelector('[data-publish]').click()")
    await waitFor(status + ".startsWith('2 files copied')")
    const directory = (await webContents.executeJavaScript(status)).split(' · ')[1]
    assert.ok(directory.startsWith(destination + sep))
    const manifest = JSON.parse(await readFile(join(directory, 'asset-viewer-handoff.json'), 'utf8'))
    assert.equal(manifest.project.engine, 'defold')
    assert.equal(manifest.folder, 'assets/asset-viewer')
    assert.deepEqual(manifest.entries.map(entry => entry.source.name).sort(), ['pine-tree.glb', 'woodland-cabin.glb'])
    assert.equal(manifest.native.objects.length, 2)
    assert.deepEqual(manifest.native.target, { version: '1.14.1' })
    assert.ok(manifest.native.objects.every(item => item.type === 'model'))
    assert.match(await readFile(join(directory, manifest.native.collection), 'utf8'), /prototype:.*\.go"/)
    for (const file of [...manifest.files, ...manifest.native.files]) {
      const bytes = await readFile(join(directory, file.path))
      assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256)
    }
    if (screenshot) {
      await mkdir(dirname(screenshot), { recursive: true })
      await webContents.executeJavaScript(`${panel}.scrollIntoView({ block: 'center' })
        new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`)
      await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
    }
    await webContents.executeJavaScript(`{
      const language = ${panel}.querySelector('[data-language]')
      language.value = 'ru'
      language.dispatchEvent(new Event('change'))
    }`)
    console.log('Desktop handoff: reviewed a Defold collection in English and verified both GLBs and their native objects.')
  } finally {
    dialog.showOpenDialog = showOpenDialog
    await rm(destination, { recursive: true, force: true })
  }
}
