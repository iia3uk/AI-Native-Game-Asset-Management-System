import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export async function verifyIndexLanguage(webContents, waitFor, screenshot) {
  const execute = script => webContents.executeJavaScript(script)
  const setLanguage = language => execute(
    "document.querySelector('#index-language').value = " + JSON.stringify(language) +
    "; document.querySelector('#index-language').dispatchEvent(new Event('change'))"
  )
  await execute("document.querySelector('#index-quality-edit').click()")
  await waitFor("!document.querySelector('#index-quality-editor').hidden")
  await execute([
    "document.querySelector('#index-search').value = 'Unsubmitted query'",
    "document.querySelector('#index-metadata').elements.note.value = 'Unsaved catalog note'",
    "document.querySelector('#index-quality-editor').elements.maxTriangles.value = '240'",
    "Array.from(document.querySelectorAll('#index-results li')).find(row => row.querySelector('button').firstChild.textContent === 'woodland-cabin.glb').querySelector('input').click()",
    "document.querySelector('#index-quality-editor').elements.maxTriangles.focus()",
  ].join('\n'))
  const before = await execute("Array.from(document.querySelectorAll('#index-results button')).map(button => button.dataset.id)")
  const scanCounts = await execute("document.querySelector('#index-job-status').textContent.match(/\\d+/g)")
  assert.equal(scanCounts.length, 4)
  await setLanguage('en')
  assert.deepEqual(await execute("Array.from(document.querySelectorAll('#index-results button')).map(button => button.dataset.id)"), before)
  assert.deepEqual(await execute([
    "[document.querySelector('#index-heading').textContent, document.querySelector('#index-count').textContent,",
    "document.querySelector('#index-job-status').textContent, document.querySelector('#index-file-info dt').textContent,",
    "document.querySelector('#index-note').value, document.querySelector('#index-search').value,",
    "document.querySelector('#index-quality-profile').value, document.activeElement.name, document.activeElement.value,",
    "document.querySelector('#index-selection [data-count]').textContent,",
    "document.querySelector('#projects-language').value ]",
  ].join('\n')), ['Asset library', '10 files indexed', 'Added: ' + scanCounts[0] + ' · Changed: ' + scanCounts[1] + ' · Moved: ' + scanCounts[2] + ' · Missing: ' + scanCounts[3], 'Path',
    'Unsaved catalog note', 'Unsubmitted query', 'custom-project', 'maxTriangles', '240', '1 of 100 selected',
    'en'])
  assert.match(await execute("document.querySelector('#index-results input:checked').getAttribute('aria-label')"), /^Select .*woodland-cabin\.glb$/)
  assert.match(await execute("document.querySelector('#index-classification').textContent"), /Architecture/i)
  assert.match(await execute("document.querySelector('#index-metrics').textContent"), /Triangles252/)
  assert.match(await execute("document.querySelector('#index-quality-report').textContent"), /Maximum triangles.*Passed/)
  assert.equal(await execute("document.querySelector('[data-limit=maxTriangles]').textContent"), 'Maximum triangles')
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await execute("document.querySelector('#index-metadata').scrollIntoView({block:'start'})")
    await execute("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  const root = await execute("document.querySelector('#index-root').value")
  const missing = join(process.env.ASSET_VIEWER_DATA_DIR, 'unavailable-test-library')
  await execute("document.querySelector('#index-root').value = " + JSON.stringify(missing) +
    "; document.querySelector('#index-connect').requestSubmit()")
  await waitFor("document.querySelector('#index-status').textContent === 'The library folder is unavailable. Check the path and try again.'")
  await setLanguage('ru')
  assert.equal(await execute("document.querySelector('#index-status').textContent"), 'Папка не найдена или недоступна.')
  await execute("document.querySelector('#index-root').value = " + JSON.stringify(root))
  assert.equal(await execute("document.querySelector('#index-quality-editor').elements.maxTriangles.value"), '240')
  assert.equal(await execute("document.querySelector('#index-analysis').open"), true)
  assert.equal(await execute("document.querySelector('#index-selection [data-count]').textContent"), 'Выбрано 1 из 100')
  await execute([
    "document.querySelector('#index-quality-cancel').click()",
    "document.querySelector('#index-selection [data-clear]').click()",
    "document.querySelector('#index-search').value = ''",
  ].join('\n'))
  console.log('Desktop index: Russian and English preserve the query, selected asset, scan report, unsaved metadata and draft budget.')
}
