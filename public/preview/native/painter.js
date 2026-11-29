import { sizeLabel } from '../../catalog/format.js'
import { json, post } from '../../shared/http.js'
import { nativeFileRoute } from '../loaders/prepare.js'
import { tr, viewerLocale } from '../../viewer/language.js'

export function painterCompanion(file, resources) {
  const stem = file.path.slice(0, -4).toLowerCase()
  const name = stem.split('/').at(-1)
  for (const ext of ['glb', 'gltf']) {
    for (const path of [stem + '.' + ext, stem + '/' + name + '.' + ext]) {
      const matches = resources.filter(resource => resource.kind === 'model' && resource.preview &&
        resource.path.toLowerCase() === path)
      if (matches.length === 1) return matches[0]
    }
  }
  return null
}

export async function readPainterProject(file, folder, pack, signal, geometry) {
  const operation = geometry ? 'painter-preview' : 'painter'
  const options = { ...post({}), signal }
  const route = nativeFileRoute(folder, pack, operation, file)
  if (!geometry) return json(route, options)
  const response = await fetch(route, options)
  if (!response.ok) return { code: 'painter-project-unavailable' }
  if (response.headers.get('content-type') !== 'model/gltf-binary') return response.json()
  const summary = Uint8Array.from(atob(response.headers.get('x-asset-viewer-painter')), char => char.charCodeAt(0))
  const project = JSON.parse(new TextDecoder().decode(summary))
  return { project, blob: await response.blob() }
}

export function painterSummary(project, geometry) {
  const details = [tr('Встроенная геометрия', 'Embedded mesh') + ' · ' + sizeLabel(project.meshBytes, viewerLocale())]
  if (project.textureSets.length) details.push(tr('Наборы текстур', 'Texture sets') + ' · ' + project.textureSets.slice(0, 8).join(', '))
  if (geometry) details.push(tr('Для окрашенных материалов загрузите экспорт glTF из Painter.',
    'For painted materials, use a glTF export from Painter.'))
  return details.join(' · ')
}

export function painterInstructions(file) {
  if (file.ext === 'spp') return tr(
    'Для 3D-просмотра экспортируйте из Painter «glTF PBR Metal Roughness» рядом с проектом под тем же именем.',
    'For a 3D preview, export glTF PBR Metal Roughness from Painter next to the project with the same name.')
  return tr('Для просмотра материала экспортируйте карты из Substance 3D.', 'Export maps from Substance 3D to preview this material.')
}

export function painterError(code) {
  if (code === 'painter-project-limit') return tr('Проект превышает лимит чтения 256 МиБ.', 'The project exceeds the 256 MiB inspection limit.')
  if (code === 'painter-project-busy') return tr('Другой проект Painter ещё читается. Повторите выбор файла.', 'Another Painter project is being read. Reselect this file to retry.')
  if (code === 'painter-project-changed') return tr('Файл проекта изменился. Выберите его снова.', 'The project changed. Select it again.')
  return tr('Эту версию файла Painter не удалось прочитать.', 'Could not read this Painter file version.')
}
