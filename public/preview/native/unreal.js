import { json, post } from '../../shared/http.js'
import { errorText, showViewerText, tr, viewerLabel } from '../../viewer/language.js'
import { nativeFileRoute } from '../loaders/prepare.js'

export function mountFabUnrealImport(button, notice, { state, stage }) {
  function select(file) {
    button.hidden = !(window.assetViewerDesktop && !state.folder && state.active &&
      ['uasset', 'umap'].includes(file?.ext))
    button.disabled = false
  }

  button.addEventListener('click', async () => {
    const { file, active, load } = state
    if (button.hidden || button.disabled || !file || !active) return
    button.disabled = true
    try {
      const { source } = await json(nativeFileRoute(null, active, 'unreal-source', file), post({}))
      if (load !== state.load) return
      if (!stage(source)) showViewerText(notice, () => tr(
        'Дождитесь завершения текущего импорта и повторите попытку.',
        'Wait for the current import to finish and try again.'))
    } catch (error) {
      if (load === state.load) showViewerText(notice, () => errorText(error))
    } finally {
      if (load === state.load) button.disabled = false
    }
  })
  showViewerText(button, () => tr('Открыть обработку набора Unreal', 'Open Unreal pack processing'))
  return { select }
}

export const isUnrealSourceFile = file => file.ext === 'uasset' || file.ext === 'umap'

const mimeFormats = new Map([['model/gltf-binary', 'glb'], ['image/png', 'png'], ['audio/wav', 'wav']])

export async function readUnrealPreview(file, folder, pack, signal) {
  if (file.ext === 'umap') return { code: 'unreal-open-in-editor' }
  const response = await fetch(nativeFileRoute(folder, pack, 'unreal-preview', file), { ...post({}), signal })
  if (!response.ok) return { code: 'unreal-unsupported-preview' }
  const format = mimeFormats.get(response.headers.get('content-type'))
  return format ? { format, blob: await response.blob() } : await response.json()
}

export function unrealPreviewMessage(result) {
  if (result.levelActor) return tr('Это актор уровня Unreal, а не отдельная модель. Найдите связанные модели в наборе или откройте обработку набора.',
    'This is an Unreal level actor, not a standalone model. Find related models in the pack or open pack processing.')
  if (result.blueprint) return tr('Blueprint Unreal. Связанные модели доступны в панели справа.',
    'Unreal Blueprint. Referenced models are available in the details panel.')
  if (result.code === 'unreal-preview-limit') return tr('Файл превышает лимит предпросмотра 48 МиБ. Используйте импорт набора.',
    'The file exceeds the 48 MiB preview limit. Use pack import.')
  if (result.code === 'unreal-preview-busy') return tr('Подготовка других файлов ещё идёт. Выберите файл снова.',
    'Other previews are still being prepared. Select this file again.')
  if (result.code === 'unreal-open-in-editor') return tr('Для этого файла нужен Unreal. Поддерживаемые ресурсы можно извлечь при импорте набора.',
    'This file requires Unreal. Use pack import to extract supported resources.')
  return tr('Из этого исходника не удалось получить предпросмотр. Попробуйте обработать набор Unreal.',
    'No preview could be extracted from this source. Try processing the Unreal pack.')
}

export function showBlueprintMeshes(container, refs, resources, select) {
  const paths = new Set(refs.map(ref => ref.slice('/Game/'.length).toLowerCase() + '.uasset'))
  const matches = new Map()
  for (const resource of resources) {
    const path = (resource.displayPath ?? resource.path).toLowerCase()
    for (const ref of paths) {
      if (path === ref || path.endsWith('/' + ref)) matches.set(ref, matches.has(ref) ? null : resource)
    }
  }
  const linked = [...matches.values()].filter(Boolean)
  if (!linked.length) return false
  const title = viewerLabel('p', 'notice', () => tr('Модели, на которые ссылается Blueprint', 'Models referenced by the Blueprint'))
  container.replaceChildren(title, ...linked.map(asset => {
    const button = viewerLabel('button', 'control collision-link', () => asset.name)
    button.type = 'button'
    button.addEventListener('click', () => select(asset))
    return button
  }))
  container.hidden = false
  return true
}
