import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { AssetIndex } from '../../core/index/asset-index.mjs'
import { dataPaths } from '../../core/config/data-paths.mjs'
import { writeUnityFixture } from '../fixtures/unitypackage.mjs'

export async function verifyProcessingQueue(webContents, waitFor, screenshot) {
  const paths = dataPaths()
  const path = await writeUnityFixture(join(paths.data, 'Queue-smoke.unitypackage'))
  const digest = createHash('sha256').update(await readFile(path)).digest('hex')
  const index = await AssetIndex.open(paths.database)
  let paused
  try {
    paused = index.jobs.enqueueImport(path, digest, '', {}, job => index.jobs.pauseImport(job.id))
    assert.equal(paused.status, 'paused')
  } finally {
    await index.close()
  }
  const row = 'document.querySelector("#queue-jobs [data-id=\\"' + paused.id + '\\"]")'
  const select = (id, value) => webContents.executeJavaScript(`{
    const field = document.getElementById(${JSON.stringify('queue-' + id)})
    field.value = ${JSON.stringify(value)}
    field.dispatchEvent(new Event('change'))
  }`)
  await webContents.executeJavaScript("document.querySelector('#queue-mode').click()")
  await select('type', 'package-import')
  await select('state', 'paused')
  await waitFor(row + '?.querySelector("[data-action=resume]")')
  await select('language', 'en')
  await waitFor(row + '?.textContent.includes("Resume")')
  assert.match(await webContents.executeJavaScript(row + '.textContent'), /Queue-smoke.unitypackage.*Paused/)
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  await webContents.executeJavaScript(row + '.querySelector("[data-action=resume]").click()')
  await waitFor('!' + row)
  await select('state', 'finished')
  await waitFor(row + '?.textContent.includes("Completed")')
  await webContents.executeJavaScript("document.querySelector('#queue-close').click()")
  console.log('Desktop queue: filtered a paused package, resumed it and verified the saved completion.')
}
