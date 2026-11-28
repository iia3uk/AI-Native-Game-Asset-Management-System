import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

export async function verifyGameProjects(webContents, waitFor, screenshot) {
  await webContents.executeJavaScript(`
    document.querySelector('#index-close').click()
    document.querySelector('#projects-mode').click()
  `)
  await waitFor("document.querySelector('#projects-dialog').open && !document.querySelector('#projects-new').disabled")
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
  await webContents.executeJavaScript(`Array.from(${list}.querySelectorAll('li'))
    .find(item => item.querySelector('strong').textContent === 'woodland-cabin.glb').querySelector('button').click()`)
  await waitFor("document.querySelector('#index-dialog').open && document.querySelector('#index-name').textContent === 'woodland-cabin.glb' && document.querySelector('#index-results').getAttribute('aria-busy') === 'false'")
  console.log('Desktop projects: saved a project, selected two recommendations, downloaded a plan and opened the indexed card.')
}
