import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function verifyEmptyOverview(webContents, waitFor) {
  await webContents.executeJavaScript("document.querySelector('#overview-mode').click()")
  await waitFor("document.querySelector('#overview-asset-count').textContent === '0' && !document.querySelector('#overview-empty-libraries').hidden")
  await webContents.executeJavaScript("document.querySelector('#overview-dialog [data-go=connect]').click()")
  await waitFor("document.querySelector('#index-dialog').open && document.activeElement.id === 'index-root'")
  await webContents.executeJavaScript("document.querySelector('#index-close').click()")
}

export async function verifyDashboard(webContents, waitFor, screenshot) {
  const openOverview = () => webContents.executeJavaScript("document.querySelector('#overview-mode').click()")
  const assetCount = "Number(document.querySelector('#overview-asset-count').textContent.replace(/\\s/g, ''))"
  const firstJob = "document.querySelector('#overview-jobs [data-go=job]')"
  const firstRun = "document.querySelector('#overview-runs [data-go=run]')"
  await webContents.executeJavaScript("if (document.querySelector('#index-dialog').open) document.querySelector('#index-close').click()")
  await openOverview()
  await waitFor(assetCount + ' > 0 && Boolean(' + firstJob + ') && Boolean(' + firstRun + ')')
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  const jobId = await webContents.executeJavaScript(firstJob + '.dataset.id')
  await webContents.executeJavaScript(firstJob + '.click()')
  await waitFor(`document.querySelector('#queue-dialog').open && document.querySelector('#queue-jobs li')?.dataset.id === ${JSON.stringify(jobId)}
    && document.querySelectorAll('#queue-jobs li').length === 1`)
  await webContents.executeJavaScript("document.querySelector('#queue-full').click()")
  await waitFor("document.querySelectorAll('#queue-jobs li').length > 1")
  await webContents.executeJavaScript("document.querySelector('#queue-close').click()")

  await openOverview()
  const runId = await webContents.executeJavaScript(firstRun + '.dataset.id')
  await webContents.executeJavaScript(firstRun + '.click()')
  await waitFor(`document.querySelector('#index-dialog').open && document.querySelector('#index-automation').open
    && document.querySelector('#index-automation [data-runs]').value === ${JSON.stringify(runId)}`)
  await webContents.executeJavaScript("document.querySelector('#index-close').click()")

  await openOverview()
  const firstLibrary = "document.querySelector('#overview-libraries [data-go=library]')"
  const libraryId = await webContents.executeJavaScript(firstLibrary + '.dataset.id')
  await webContents.executeJavaScript(firstLibrary + '.click()')
  await waitFor("document.querySelector('#index-dialog').open && document.querySelector('#index-results').getAttribute('aria-busy') === 'false' && document.querySelector('#index-library').value === " + JSON.stringify(libraryId))
  await webContents.executeJavaScript("document.querySelector('#index-close').click()")

  for (const [action, target] of [['importer', 'package-importer'], ['duplicates', 'index-duplicates']]) {
    await webContents.executeJavaScript(`document.getElementById(${JSON.stringify(target)}).open = false`)
    await openOverview()
    await webContents.executeJavaScript("document.querySelector('#overview-dialog [data-go=" + action + "]').click()")
    await waitFor("document.querySelector('#index-dialog').open && document.getElementById(" + JSON.stringify(target) + ").open")
    await webContents.executeJavaScript("document.querySelector('#index-close').click()")
  }

  await openOverview()
  await webContents.executeJavaScript(`{
    const language = document.querySelector('#overview-language')
    language.value = 'en'
    language.dispatchEvent(new Event('change'))
  }`)
  assert.equal(await webContents.executeJavaScript("document.querySelector('#overview-heading').textContent"), 'Overview')
  await webContents.executeJavaScript("document.querySelector('#overview-dialog [data-go=search]').click()")
  await waitFor("document.querySelector('#index-dialog').open && document.querySelector('#index-search-mode').value === 'smart' && document.activeElement.id === 'index-search'")
  await webContents.executeJavaScript("document.querySelector('#index-close').click()")
  console.log('Desktop overview: opened an empty profile and followed library, job, workflow, importer and search links.')
}
