import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { verifyAssistantReport, verifyVisualShortlist } from './assistant-report.mjs'

export async function verifyEmptyAssistant(webContents, waitFor) {
  await webContents.executeJavaScript("document.querySelector('#assistant-mode').click()")
  await waitFor("document.querySelector('#assistant-dialog').open && !document.querySelector('#assistant-connect').hidden")
  await webContents.executeJavaScript("document.querySelector('#assistant-connect').click()")
  await waitFor("document.querySelector('#index-dialog').open && document.activeElement.id === 'index-root'")
  await webContents.executeJavaScript("document.querySelector('#index-close').click()")
}

export async function verifyAssistant(webContents, waitFor, screenshot) {
  const execute = source => webContents.executeJavaScript(source)
  const find = "document.querySelector('#assistant-find')"
  const coverage = "document.querySelector('#assistant-coverage')"
  const form = "document.querySelector('#assistant-form')"
  const draft = 'Pine models under 5000 triangles\nМодели woodland cabin\nAudio qzunmatched99'
  await execute(`{
    document.querySelector('#overview-mode').click()
    document.querySelector('#overview-dialog [data-go=assistant]').click()
    const language = document.querySelector('#assistant-language')
    language.value = 'ru'
    language.dispatchEvent(new Event('change'))
  }`)
  await waitFor("document.querySelector('#assistant-dialog').open && !document.querySelector('#assistant-form fieldset').disabled")
  await execute(`{
    const brief = ${form}.elements.brief
    brief.value = ${JSON.stringify(draft)}
    brief.dispatchEvent(new Event('input', { bubbles: true }))
    ${form}.requestSubmit()
  }`)
  await waitFor(coverage + ".textContent === 'Варианты для 2 из 3 задач' && !" + find + ".disabled")
  assert.equal(await execute("document.querySelector('#assistant-collection-tools').hidden"), true)
  assert.equal(await execute("document.querySelector('#assistant-groups').querySelectorAll('.assistant-no-match').length"), 1)
  await execute("document.querySelector('#assistant-new').click()")
  await waitFor("document.querySelector('#projects-dialog').open && !document.querySelector('#projects-new').disabled")
  const projectForm = "document.querySelector('#projects-form')"
  assert.equal(await execute(projectForm + '.elements.brief.value'), draft)
  await execute(`{
    const project = ${projectForm}
    project.elements.name.value = 'Подбор локации'
    project.elements.engine.value = 'defold'
    project.elements.maxTriangles.value = '5000'
    project.requestSubmit()
  }`)
  await waitFor("document.querySelector('#projects-status').textContent === 'Проект сохранён.'")
  const projectId = await execute("document.querySelector('#projects-select').value")
  await execute(`{
    document.querySelector('#projects-close').click()
    document.querySelector('#assistant-mode').click()
  }`)
  await waitFor(`Array.from(${form}.elements.project.options).some(option => option.value === ${JSON.stringify(projectId)})
    && !${form}.querySelector('fieldset').disabled`)
  await execute(`{
    const project = ${form}.elements.project
    project.value = ${JSON.stringify(projectId)}
    project.dispatchEvent(new Event('change'))
  }`)
  await waitFor('!' + find + '.disabled')
  await execute(form + '.requestSubmit()')
  await waitFor(coverage + ".textContent === 'Варианты для 2 из 3 задач' && !" + find + ".disabled")
  await execute("document.querySelector('#assistant-top').click()")
  const verifyTranslatedReport = await verifyAssistantReport(execute, waitFor)
  assert.ok(!(await execute("document.querySelector('#assistant-groups .assistant-group:last-child').textContent")).includes('треугольников'))
  const selection = "document.querySelector('#assistant-selection')"
  assert.match(await execute(selection + '.textContent'), /Выбрано 2.*Выбор для 2 из 3 задач/)
  await execute("document.querySelector('#assistant-add').click()")
  await waitFor("document.querySelector('#assistant-status').textContent === 'Добавлено файлов — 2'")
  await execute(`{
    const language = document.querySelector('#assistant-language')
    language.value = 'en'
    language.dispatchEvent(new Event('change'))
  }`)
  assert.equal(await execute(coverage + '.textContent'), 'Matches for 2 of 3 tasks')
  assert.match(await execute(selection + '.textContent'), /2 selected/)
  await verifyTranslatedReport()
  await execute("document.querySelector('#assistant-open-collection').click()")
  await waitFor("document.querySelector('#projects-dialog').open && document.querySelector('#projects-results-status').textContent === '2 assets in collection'")
  assert.deepEqual((await execute("Array.from(document.querySelectorAll('#projects-results strong')).map(card => card.textContent)")).sort(),
    ['pine-tree.glb', 'woodland-cabin.glb'])
  await execute("document.querySelector('#projects-close').click()")
  await verifyVisualShortlist(execute, waitFor)
  if (screenshot) {
    await mkdir(dirname(screenshot), { recursive: true })
    await execute('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    await writeFile(screenshot, (await webContents.capturePage(undefined, { stayHidden: true })).toPNG())
  }
  await execute(`{
    const language = document.querySelector('#assistant-language')
    language.value = 'en'
    language.dispatchEvent(new Event('change'))
  }`)
  await execute("document.querySelector('#assistant-close').click()")
  console.log('Desktop assistant: matched saved visual evidence on request, translated the review and reopened the saved collection.')
}
