import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { dialog } from 'electron'

async function projectLanguage(webContents, value) {
  await webContents.executeJavaScript(`{
    const field = document.querySelector('#projects-language')
    field.value = ${JSON.stringify(value)}
    field.dispatchEvent(new Event('change'))
  }`)
}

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
  const game = join(process.env.ASSET_VIEWER_DATA_DIR, 'defold-project-smoke')
  const projectFile = join(game, 'game.project')
  await mkdir(game)
  await writeFile(projectFile, '[project]\ntitle = Project resources smoke\n')
  await writeFile(join(game, 'main.collection'), 'name: "main"\n')
  await webContents.executeJavaScript(`
    document.querySelector('#index-close').click()
    document.querySelector('#projects-mode').click()
  `)
  await waitFor("document.querySelector('#projects-dialog').open && !document.querySelector('#projects-new').disabled")
  await webContents.executeJavaScript("document.querySelector('#projects-new').click()")
  await selectDefoldBuild(webContents, waitFor)
  await webContents.executeJavaScript(`{
    const form = document.querySelector('#projects-form')
    form.elements.name.value = 'Сосновое озеро'
    form.elements.genre.value = 'Рыбалка'
    form.elements.style.value = 'Стилизация'
    form.elements.platform.value = 'ПК'
    form.elements.brief.value = 'Рыбалка у озера в сосновом лесу. Нужны сосны и дома.'
    form.elements.maxTriangles.value = '5000'
    form.elements.defoldProject.value = ${JSON.stringify(projectFile)}
  }`)
  await projectLanguage(webContents, 'en')
  assert.deepEqual(await webContents.executeJavaScript(`(() => {
    const form = document.querySelector('#projects-form')
    return [document.querySelector('#projects-heading').textContent,
      document.querySelector('#projects-mode').textContent,
      document.querySelector('#projects-handoff').lang,
      form.elements.name.value, form.elements.defoldProject.value, form.elements.defoldVersion.value, form.elements.brief.placeholder]
  })()`), ['Game projects', 'Projects', 'en', 'Сосновое озеро', projectFile, '1.14.1',
    'Stylized fishing by a lake in a pine forest'])
  await webContents.executeJavaScript("document.querySelector('#projects-form').requestSubmit()")
  const list = "document.querySelector('#projects-results')"
  await waitFor(list + ".textContent.includes('woodland-cabin.glb') && " + list + ".textContent.includes('pine-tree.glb')")
  await waitFor("document.querySelector('#projects-status').textContent === 'Project saved.' && document.querySelector('#projects-collection').selectedOptions[0].textContent === 'Shortlist · 0'")
  assert.equal(await webContents.executeJavaScript("document.querySelector('[name=defoldVersion]').value"), '1.14.1')
  const resources = "document.querySelector('#projects-defold [data-status]')"
  await webContents.executeJavaScript(`
    document.querySelector('#projects-defold').open = true
    document.querySelector('#projects-defold [data-scan]').click()
  `)
  await waitFor(resources + ".textContent === 'Project resources smoke · 2D · 1 resource'")
  await projectLanguage(webContents, 'ru')
  assert.equal(await webContents.executeJavaScript(resources + '.textContent'), 'Project resources smoke · 2D · 1 ресурс')
  await projectLanguage(webContents, 'en')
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
    items.find(item => item.querySelector('strong').textContent === 'pine-tree.glb').querySelector('input').focus()
  }`)
  await projectLanguage(webContents, 'ru')
  assert.deepEqual(await webContents.executeJavaScript(`(() => {
    const rows = Array.from(${list}.querySelectorAll('li:has(input:checked)'))
    return [rows.map(row => row.querySelector('strong').textContent).sort(),
      rows.every(row => row.querySelector('button').textContent === 'Карточка'),
      document.activeElement.getAttribute('aria-label')]
  })()`), [['pine-tree.glb', 'woodland-cabin.glb'], true, 'Выбрать pine-tree.glb'])
  await projectLanguage(webContents, 'en')
  assert.equal(await webContents.executeJavaScript("document.activeElement.getAttribute('aria-label')"), 'Select pine-tree.glb')
  await webContents.executeJavaScript("document.querySelector('#projects-bulk').click()")
  await waitFor("document.querySelector('#projects-status').textContent === 'Added 2'")
  await webContents.executeJavaScript("document.querySelector('#projects-collections-tab').click()")
  await waitFor("document.querySelector('#projects-results-status').textContent === '2 assets in collection'")
  await webContents.executeJavaScript(`{
    const form = document.querySelector('#projects-collection-form')
    form.elements.name.value = 'Shortlist'
    form.requestSubmit()
  }`)
  await waitFor("document.querySelector('#projects-status').textContent === 'A collection with that name already exists.'")
  await projectLanguage(webContents, 'ru')
  assert.equal(await webContents.executeJavaScript("document.querySelector('#projects-status').textContent"), 'Коллекция с таким названием уже есть.')
  assert.equal(await webContents.executeJavaScript("document.querySelector('#projects-collection-form input').value"), 'Shortlist')
  await projectLanguage(webContents, 'en')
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
    await waitFor("document.querySelector('#projects-status').textContent.includes('Page export plan ready')")
    assert.equal(await Promise.race([download, delay(3000, 'timeout', { ref: false })]), 'completed')
    const plan = JSON.parse(await readFile(output, 'utf8'))
    assert.equal(plan.project.engine, 'defold')
    assert.deepEqual(plan.assets.map(entry => entry.source.name).sort(), ['pine-tree.glb', 'woodland-cabin.glb'])
  } finally {
    webContents.session.removeListener('will-download', downloaded)
  }
  await verifyProjectHandoff(webContents, waitFor, process.env.ASSET_VIEWER_SMOKE_PROJECT_HANDOFF_SCREENSHOT)
  assert.equal(await readFile(projectFile, 'utf8'), '[project]\ntitle = Project resources smoke\n')
  await webContents.executeJavaScript(`Array.from(${list}.querySelectorAll('li'))
    .find(item => item.querySelector('strong').textContent === 'woodland-cabin.glb').querySelector('button').click()`)
  await waitFor("document.querySelector('#index-dialog').open && document.querySelector('#index-name').textContent === 'woodland-cabin.glb' && document.querySelector('#index-results').getAttribute('aria-busy') === 'false'")
  console.log('Desktop projects: switched languages with drafts, focus, selections and scan results intact, then exported to Defold.')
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
    await projectLanguage(webContents, 'en')
    await webContents.executeJavaScript(`{
      const panel = ${panel}
      panel.open = true
      panel.querySelector('input').value = 'relative-export-folder'
      panel.querySelector('form').requestSubmit()
    }`)
    await waitFor("document.querySelector('#projects-status').textContent === 'Choose an existing export folder.'")
    await webContents.executeJavaScript(panel + ".querySelector('[data-browse]').click()")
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
    await projectLanguage(webContents, 'ru')
    console.log('Desktop handoff: reviewed a Defold collection in English and verified both GLBs and their native objects.')
  } finally {
    dialog.showOpenDialog = showOpenDialog
    await rm(destination, { recursive: true, force: true })
  }
}
