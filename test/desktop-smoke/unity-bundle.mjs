import { basename } from 'node:path'

export async function verifyUnityBundle(webContents, waitFor, fixture,
  { standalone = false, materials = false, linked = false, pbr = false, skin = false, largeTexture = false,
    specular = false, urp = false, simpleLit = false, hdrp = false, unlit = false, details = false, hdrpDetails = false, expected } = {}) {
  const name = expected?.name ?? (largeTexture ? 'Bc1_8K' : hdrpDetails ? 'HdrpDetailMesh' : details ? 'UrpDetailMesh' : unlit ? 'UrpUnlitMesh' :
    hdrp ? 'HdrpLitMesh' : simpleLit ? 'SimpleLitMesh' :
    urp ? 'UrpLitMesh' : specular ? 'SpecularMesh' :
    skin ? 'SkinnedBody' : pbr ? 'PbrMesh' : linked ? 'LinkedMesh' : materials ? 'Painted' : 'Triangle')
  const preview = largeTexture ? 'Texture-' + name + '.png' : 'Mesh-' + name + '.glb'
  await webContents.executeJavaScript(`
    if (!document.querySelector('#index-dialog').open) document.querySelector('#index-mode').click()
    document.querySelector('#package-importer').open = true
    document.querySelector('#package-path').value = ${JSON.stringify(fixture)}
    document.querySelector('#package-form').requestSubmit()
  `)
  const label = standalone ? 'Бинарный файл Unity' : 'UnityFS 8'
  await waitFor(`document.querySelector('#package-plans').textContent.includes(${JSON.stringify(label)})`)
  await waitFor(`document.querySelector('#package-plans').textContent.includes('${name} ·')`)
  if (linked) {
    await waitFor(`['Бандлы из манифеста', 'linked-paint.bundle', 'linked-images.bundle']
      .every(text => document.querySelector('#package-plans').textContent.includes(text))`)
  }
  if (skin) await waitFor("document.querySelector('#package-plans').textContent.includes('Костей 7, влияний до 7')")
  const compressed = await webContents.executeJavaScript("document.querySelector('#package-plans').textContent.includes('StreamedDXT5 · DXT5')")
  await webContents.executeJavaScript("document.querySelector('#package-plans button').click()")
  const row = `Array.from(document.querySelector('#package-jobs').children)
    .find(item => item.firstElementChild.textContent.startsWith(${JSON.stringify(basename(fixture) + ' · ')}))`
  await waitFor(`(${row})?.firstElementChild.textContent.includes('В индексе')`)
  await webContents.executeJavaScript(`{
    const bundle = ${row}
    bundle.querySelector('details').open = true
    Array.from(bundle.querySelectorAll('button')).find(button => button.textContent === 'Показать файлы').click()
  }`)
  await waitFor(`(${row})?.textContent.includes('${preview}')`)
  if (expected) {
    await waitFor(`${JSON.stringify(expected.report)}.every(text => (${row})?.textContent.includes(text))`)
  } else if (materials) {
    await waitFor(`(${row})?.textContent.includes('Материалы восстановлены в GLB') &&
      (${row})?.textContent.includes('Разные префабы назначают этому мешу разные материалы') &&
      (${row})?.textContent.includes('Material-Front.json')`)
  } else if (linked) {
    await waitFor(`(${row})?.textContent.includes('Материалы восстановлены в GLB') &&
      (${row})?.textContent.includes('Texture-LinkedPaintColor.png')`)
  } else if (urp) {
    await waitFor(`(${row})?.textContent.includes('Материалы восстановлены в GLB') &&
      (${row})?.textContent.includes('цвет отражений') &&
      (${row})?.textContent.includes('Режим смешивания не восстановлен')`)
  } else if (simpleLit) {
    await waitFor(`(${row})?.textContent.includes('Освещение Simple Lit приближено к PBR в GLB') &&
      (${row})?.textContent.includes('цвет отражений')`)
  } else if (hdrp) {
    await waitFor(`(${row})?.textContent.includes('Способ проекции текстуры не поддерживается в GLB') &&
      (${row})?.textContent.includes('металличность и шероховатость, затенение')`)
  } else if (unlit) {
    await waitFor(`(${row})?.textContent.includes('Режим смешивания не восстановлен') &&
      (${row})?.textContent.includes('Карты GLB · базовый цвет')`)
  } else if (details) {
    await waitFor(`(${row})?.textContent.includes('детализация цвета') &&
      (${row})?.textContent.includes('детализация нормалей') &&
      (${row})?.textContent.includes('Карты детализации используют несовместимые UV')`)
  } else if (hdrpDetails) {
    await waitFor(`(${row})?.textContent.includes('детализация шероховатости') &&
      (${row})?.textContent.includes('детализация нормалей') &&
      (${row})?.textContent.includes('Карты детализации используют несовместимые UV')`)
  } else if (specular) {
    await waitFor(`(${row})?.textContent.includes('Карты GLB · базовый цвет, цвет отражений, шероховатость') &&
      (${row})?.textContent.includes('Прозрачность перенесена с упрощённой обработкой отражений')`)
  } else if (pbr) {
    await waitFor(`(${row})?.textContent.includes('Карты GLB · базовый цвет, металличность и шероховатость, затенение, нормали, свечение') &&
      (${row})?.textContent.includes('разные параметры выборки')`)
  } else if (skin) {
    await waitFor(`(${row})?.textContent.includes('Костей 7, влияний до 7') &&
      (${row})?.textContent.includes('Клипов 2') && (${row})?.textContent.includes('Clip-SkinReach.glb') &&
      (${row})?.textContent.includes('Texture-SkinFabricColor.png')`)
  } else if (!standalone && !largeTexture) await waitFor(`(${row})?.textContent.includes('Texture-Albedo.png')`)
  if (compressed) {
    await waitFor(`(${row})?.textContent.includes('Texture-InlineDXT1.png') && (${row})?.textContent.includes('Texture-StreamedDXT5.png')`)
  }
  await webContents.executeJavaScript(`Array.from((${row}).querySelectorAll('button'))
    .find(button => button.textContent === 'Показать в индексе').click()`)
  await waitFor(`document.querySelector('#index-results').textContent.includes('${preview}')`)
  await webContents.executeJavaScript(`Array.from(document.querySelectorAll('#index-results button'))
    .find(button => button.textContent.startsWith('${preview}')).click()`)
  await waitFor(`document.querySelector('#index-name').textContent === '${preview}' && !document.querySelector('#index-preview').disabled`)
  await webContents.executeJavaScript("document.querySelector('#index-preview').click()")
  if (largeTexture) {
    await waitFor(`!document.querySelector('#index-dialog').open &&
      document.querySelector('#stage-image').naturalWidth === 1024 &&
      document.querySelector('#stage-image').naturalHeight === 1024 &&
      new URL(document.querySelector('#stage-image').currentSrc).pathname.startsWith('/local-texture-previews/') &&
      document.querySelector('#stage-label').textContent.includes('Предпросмотр 1024 × 1024')`)
    return
  }
  const triangles = expected?.triangles ?? (details ? '5 треугольников' : (hdrp || unlit ? 4 : simpleLit || hdrpDetails ? 3 : 2) + ' треугольника')
  await waitFor(`!document.querySelector('#index-dialog').open && document.querySelector('#model-stats').textContent.includes('${triangles}')`)
  if (materials) await waitFor("document.querySelector('#color-source').textContent.includes('с текстурой 2')")
  if (linked || pbr || skin || urp || simpleLit || hdrp || unlit || details || hdrpDetails || expected) {
    await waitFor("document.querySelector('#color-source').textContent.includes('с текстурой')")
  }
  if (skin) await verifySkinClips(webContents, waitFor)
}

async function verifySkinClips(webContents, waitFor) {
  const clips = "Array.from(document.querySelector('#animation').options).map(item => item.textContent).sort().join(',')"
  const player = "document.querySelector('#play')"
  await waitFor(`!document.querySelector('#animation-tools').hidden && ${clips} === 'SkinPulse,SkinReach'`)
  await webContents.executeJavaScript(`${player}.click()`)
  await waitFor(`${player}.getAttribute('aria-pressed') === 'true'`)

  const preview = 'Clip-SkinReach.glb'
  const item = "Array.from(document.querySelectorAll('#index-results button'))" +
    ".find(button => button.textContent.startsWith('" + preview + "'))"
  await webContents.executeJavaScript("document.querySelector('#index-mode').click()")
  await waitFor(`document.querySelector('#index-dialog').open &&
    document.querySelector('#index-results').getAttribute('aria-busy') === 'false' && Boolean(${item})`)
  await webContents.executeJavaScript(`(${item}).click()`)
  await waitFor(`document.querySelector('#index-name').textContent === '${preview}' && !document.querySelector('#index-preview').disabled`)
  await webContents.executeJavaScript("document.querySelector('#index-preview').click()")
  const stats = "document.querySelector('#model-stats').textContent"
  await waitFor(`!document.querySelector('#index-dialog').open && ${stats}.includes('Скелет') && ${stats}.includes('7 костей') &&
    !document.querySelector('#animation-tools').hidden && ${clips} === 'SkinReach'`)
  await webContents.executeJavaScript(`${player}.click()`)
  await waitFor(`${player}.getAttribute('aria-pressed') === 'true'`)
  await webContents.executeJavaScript(`${player}.click()`)
  await waitFor(`${player}.getAttribute('aria-pressed') === 'false'`)
}
