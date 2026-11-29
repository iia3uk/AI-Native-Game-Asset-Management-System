import assert from 'node:assert/strict'
import { join } from 'node:path'
import { saveFixtureVisualReport } from '../fixtures/saved-visual-report.mjs'

const resultRow = name => `Array.from(document.querySelectorAll('#assistant-groups .assistant-match'))
  .find(row => row.querySelector('strong').textContent === ${JSON.stringify(name)})`

async function ensureSavedReport(execute, waitFor, assetId) {
  const thumbnail = JSON.stringify('/api/index/assets/' + assetId + '/thumbnail?verified=1')
  const status = await execute(`fetch(${thumbnail}, { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(response => response.status)`)
  assert.ok([200, 202].includes(status), 'Could not prepare the assistant fixture thumbnail: ' + status)
  await waitFor(`fetch(${thumbnail}).then(response => response.json()).then(data => data.status === 'available')`)
  return saveFixtureVisualReport(join(process.env.ASSET_VIEWER_DATA_DIR, 'index.sqlite'), assetId,
    { summary: 'A timber cabin with a vermilion roof.', tags: ['Cabin', 'Wood'],
      suggestions: ['Use as a forest waystation.'] })
}

export async function verifyAssistantReport(execute, waitFor) {
  const cabin = resultRow('woodland-cabin.glb')
  const pine = resultRow('pine-tree.glb')
  const id = await execute(cabin + ".querySelector('input').value")
  const report = await ensureSavedReport(execute, waitFor, id)

  const missing = pine + ".querySelector('.assistant-visual')"
  await execute(missing + ".querySelector('summary').click()")
  await waitFor(missing + ".querySelector('[role=status]').textContent.includes('Сохранённого отчёта нет')")
  await execute(missing + ".querySelector('summary').click()")

  const panel = cabin + ".querySelector('.assistant-visual')"
  const output = panel + ".querySelector('[data-visual-report]')"
  await execute(`{
    const heading = ${panel}.querySelector('summary')
    heading.focus()
    heading.click()
  }`)
  await waitFor('!' + output + '.hidden')
  assert.equal(await execute(output + '.lang'), 'en')
  assert.equal(await execute(output + ".querySelector('[data-summary]').textContent"), report.summary)
  assert.deepEqual(await execute(`Array.from(${output}.querySelectorAll('[data-suggestions] li')).map(item => item.textContent)`),
    report.suggestions)
  assert.match(await execute(panel + ".querySelector('[role=status]').textContent"), /на языке/)
  assert.match(await execute(cabin + '.textContent'), /Формат поддерживается Defold/)
  return async () => {
    await waitFor(panel + '.open && !' + output + '.hidden')
    assert.equal(await execute(panel + ".querySelector('summary').textContent"), 'Visual report')
    assert.equal(await execute(panel + ".querySelector('[role=status]').textContent"), '')
    assert.equal(await execute(output + ".querySelector('[data-summary]').textContent"), report.summary)
  }
}

export async function verifyVisualShortlist(execute, waitFor) {
  const form = 'document.querySelector("#assistant-form")'
  const checkbox = form + '.elements.useVisualReports'
  const fixture = process.env.ASSET_VIEWER_SMOKE_VISION === 'squeezenet-local' ? 'ImageNet' : 'vermilion'
  await execute("document.querySelector('#assistant-mode').click()")
  await waitFor(form + ".querySelector('fieldset').disabled === false")
  await execute(`{
    const brief = ${form}.elements.brief
    brief.value = ${JSON.stringify(fixture + ' models')}
    brief.dispatchEvent(new Event('input', { bubbles: true }))
    ${form}.requestSubmit()
  }`)
  await waitFor("document.querySelector('#assistant-coverage').textContent === 'Matches for 0 of 1 tasks'")
  await execute(checkbox + '.click()')
  await execute(form + '.requestSubmit()')
  await waitFor("document.querySelector('#assistant-coverage').textContent === 'Matches for 1 of 1 tasks'")
  const row = resultRow('woodland-cabin.glb')
  assert.match(await execute(row + '.textContent'), /Report match.*visual report|visual report.*Report match/)
  await execute(row + ".querySelector('.assistant-visual summary').click()")
  await waitFor('!' + row + ".querySelector('[data-visual-report]').hidden")
  assert.match(await execute(row + ".querySelector('[data-summary]').textContent"), new RegExp(fixture))
  await execute(`{
    const language = document.querySelector('#assistant-language')
    language.value = 'ru'
    language.dispatchEvent(new Event('change'))
  }`)
  await waitFor('!' + row + ".querySelector('[data-visual-report]').hidden")
  assert.equal(await execute(checkbox + '.checked'), true)
  assert.match(await execute(row + '.textContent'), /Совпадение в отчёте/)
}
