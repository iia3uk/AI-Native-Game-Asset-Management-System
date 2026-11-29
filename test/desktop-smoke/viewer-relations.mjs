import assert from 'node:assert/strict'

export async function verifyViewerRelations(webContents, waitFor) {
  const evaluate = script => webContents.executeJavaScript(script)
  const panel = "document.querySelector('#viewer-relations')"
  const modelReady = "document.querySelector('#selected-name').textContent === 'pennant.obj' && " +
    "!document.querySelector('#stage-canvas').hidden"
  const texture = `${panel}.querySelector('[data-path="Props/pennant.svg"] button')`
  const back = panel + ".querySelector('[data-back]')"
  await evaluate(`Array.from(document.querySelectorAll('#index-results button'))
    .find(button => button.firstChild.textContent === 'pennant.obj').click()`)
  await waitFor("document.querySelector('#index-name').textContent === 'pennant.obj' && !document.querySelector('#index-preview').disabled")
  await evaluate("document.querySelector('#index-preview').click()")
  await waitFor(modelReady + ' && !' + panel + '.hidden')
  await evaluate(panel + ".querySelector('summary').click()")
  await waitFor('Boolean(' + texture + ')')
  await evaluate(texture + '.click()')
  await waitFor("document.querySelector('#selected-name').textContent === 'pennant.svg' && " +
    "!document.querySelector('#stage-image').hidden && document.querySelector('#stage-image').naturalWidth === 128")
  await waitFor(back + ".textContent === 'Назад к pennant.obj' && !" + back + ".disabled")
  await evaluate(`{
    const language = document.querySelector('#index-language')
    language.value = 'en'
    language.dispatchEvent(new Event('change'))
  }`)
  assert.equal(await evaluate(back + '.textContent'), 'Back to pennant.obj')
  await evaluate(back + '.click()')
  await waitFor(modelReady + ' && ' + panel + '.open && Boolean(' + texture + ')')
  assert.equal(await evaluate(back + '.hidden'), true)
  await evaluate(`{
    document.querySelector('#file-tabs [data-kind=all]').click()
    Array.from(document.querySelectorAll('#file-list button'))
      .find(button => button.firstChild.textContent === 'pennant.mtl').click()
  }`)
  await waitFor("document.querySelector('#selected-name').textContent === 'pennant.mtl' && !" + panel + '.open')
  await evaluate(panel + ".querySelector('summary').click()")
  await waitFor(`${panel}.querySelector('[data-path="Props/pennant.mtl"] .relation-file')?.textContent === 'pennant.mtl'`)
  assert.equal(await evaluate(back + '.hidden'), true)
  await evaluate(`{
    const language = document.querySelector('#index-language')
    language.value = 'ru'
    language.dispatchEvent(new Event('change'))
    document.querySelector('#index-mode').click()
  }`)
  await waitFor("document.querySelector('#index-dialog').open && document.querySelector('#index-results').getAttribute('aria-busy') === 'false'")
  console.log('Desktop viewer composition: opened a texture, returned to the model and resolved a file picked from the file list.')
}
