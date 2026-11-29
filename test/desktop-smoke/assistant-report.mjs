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
    { summary: 'A timber cabin with a pitched roof.', tags: ['Cabin', 'Wood'],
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
