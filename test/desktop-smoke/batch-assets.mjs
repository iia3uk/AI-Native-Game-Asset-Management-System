import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function verifyBatchAssets(webContents, waitFor, screenshot) {
  const execute = source => webContents.executeJavaScript(source)
  const idle = "document.querySelector('#index-results').getAttribute('aria-busy') === 'false'"
  const dialog = "document.querySelector('#index-dialog')"
  const selected = "document.querySelector('#index-selection [data-count]')"
  await execute(`{
    document.querySelector('#package-importer').open = false
    document.querySelector('#index-duplicates').open = false
    document.querySelector('#index-automation').open = false
    document.querySelector('#index-mode').click()
  }`)
  await waitFor(dialog + '.open && ' + idle)
  await execute(`{
    document.querySelector('#index-library').value = ''
    document.querySelector('#index-search-mode').value = 'text'
  }`)
  async function find(name) {
    await execute(`{
      document.querySelector('#index-search').value = ${JSON.stringify(name)}
      document.querySelector('#index-query').requestSubmit()
    }`)
    const row = `Array.from(document.querySelectorAll('#index-results li')).find(li =>
      li.querySelector('button')?.firstChild.textContent === ${JSON.stringify(name)})`
    await waitFor(idle + ' && Boolean(' + row + ')')
    return row
  }
  let row = await find('woodland-cabin.glb')
  const cabin = await execute('(' + row + ').querySelector("button").dataset.id')
  await execute("document.querySelector('#index-selection [data-page]').click()")
  await waitFor(selected + ".textContent === 'Выбрано 1 из 100'")
  row = await find('pine-tree.glb')
  const pine = await execute('(' + row + ').querySelector("button").dataset.id')
  await execute('(' + row + ').querySelector("input").click()')
  assert.match(await execute(selected + '.textContent'), /Выбрано 2 из 100 · вне страницы 1/)
  await execute('(' + row + ').querySelector("button").click()')
  await waitFor(idle + " && document.querySelector('#index-name').textContent === 'pine-tree.glb'")
  await execute(`{
    document.querySelector('#index-note').value = 'Несохранённая заметка'
    document.querySelector('#index-batch summary').click()
    const form = document.querySelector('#index-batch [data-metadata]')
    form.elements.applyCategory.click()
    form.elements.category.value = 'Деревья и постройки'
    form.elements.review.value = 'candidate'
    form.elements.tags.value = 'проверено, окружение'
    form.elements.tags.dispatchEvent(new Event('input', { bubbles: true }))
    form.requestSubmit()
  }`)
  const note = "document.querySelector('#index-note')"
  const metadata = "document.querySelector('#index-metadata')"
  await waitFor(idle + " && document.querySelector('#index-batch [data-result]').textContent === 'Обновлено файлов — 2'")
  assert.equal(await execute(note + '.value'), 'Несохранённая заметка')
  assert.match(await execute(metadata + '.elements.tags.value'), /проверено/)
  const project = await execute(`(async () => {
    const response = await fetch('/api/index/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Игровое окружение', engine: 'defold' }) })
    return (await response.json()).project
  })()`)
  const projectForm = "document.querySelector('#index-batch [data-collections] form')"
  await execute("document.querySelector('#index-batch [data-collections] summary').click()")
  await waitFor(projectForm + '.elements.project.options.length > 1 && !' + projectForm + '.elements.project.disabled')
  await execute(`{
    const project = ${projectForm}.elements.project
    project.value = ${JSON.stringify(project.id)}
    project.dispatchEvent(new Event('change'))
  }`)
  await waitFor('!' + projectForm + ".querySelector('button').disabled")
  await execute(projectForm + '.requestSubmit()')
  await waitFor(projectForm + ".querySelector('[role=status]').textContent === 'Добавлено файлов — 2' && " + idle)
  const ids = await execute(`(async () => {
    const params = new URLSearchParams({ collection: ${projectForm}.elements.collection.value })
    const response = await fetch('/api/index/projects/' + ${JSON.stringify(project.id)} + '/members?' + params)
    return (await response.json()).assets.map(asset => asset.id)
  })()`)
  assert.deepEqual(ids.sort(), [cabin, pine].sort())
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await execute(`document.querySelector('#index-batch').scrollIntoView({ block: 'end' });
      new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`)
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  await execute("document.querySelector('#index-selection [data-clear]').click()")
  await waitFor(selected + ".textContent === 'Выбрано 0 из 100' && document.querySelector('#index-batch').hidden")
  await execute("document.querySelector('#index-close').click()")
  console.log('Desktop batch: selected files across filters, saved metadata, retained a draft and added both files to a collection.')
}
