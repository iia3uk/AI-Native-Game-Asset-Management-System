import { tr, viewerCount, viewerQuantity, viewerLabel, viewerOption, showViewerText, showViewerTitle, viewerLocale, errorText, mountViewerLanguage } from './viewer/language.js'
import { ModelStage } from './preview/stage.js'
import { canPreviewAudio, createAudioPreview } from './preview/loaders/audio-preview.js'
import { convertedImages, decodedImages, decodedImageUrl } from './preview/loaders/image-preview.js'
import { isDataMap } from './preview/materials/textures.js'
import { isCollisionFile, visualModelFor } from './shared/model-names.js'
import { ModelThumbnails } from './preview/thumbnails.js'
import { fileReviewKey, fileReviewPack, markKey, readLocal, storageKey } from './catalog/viewer-storage.js'
import { createClassification, newCategory } from './catalog/classification.js'
import { createFolderCatalog, localTextures } from './catalog/folders.js'
import { label, normalize, sizeLabel } from './catalog/format.js'
import { renderPackList } from './catalog/pack-list.js'
import { renderFileList } from './catalog/file-list.js'
import { ensurePreview } from './preview/loaders/prepare.js'
import { painterCompanion, painterError, painterInstructions, painterSummary, readPainterProject } from './preview/native/painter.js'
import { isUnrealSourceFile, mountFabUnrealImport, readUnrealPreview, showBlueprintMeshes, unrealPreviewMessage } from './preview/native/unreal.js'
import { withActorXPreview } from './preview/loaders/actorx.js'
import { json, post } from './shared/http.js'
import { mountIndex } from './library/index.js'
import { mountProcessingQueue } from './processing-queue/index.js'
import { mountSystemSettings } from './system/index.js'
import { mountProjects } from './projects/workspace.js'
import { mountDashboard } from './dashboard/index.js'
import { mountAssistant } from './assistant/index.js'
import { mountDesktopDrop } from './desktop-drop/controller.js'
import { mountTopbar } from './navigation/topbar.js'
import { mountViewerRelations } from './viewer/relations.js'

const $ = id => document.getElementById(id)
const topbar = mountTopbar(document.querySelector('.topbar'))
const ui = Object.fromEntries([
  'all-packs', 'candidate-packs', 'candidate-count', 'search', 'category', 'result-count', 'pack-list',
  'pack-category', 'pack-title', 'pack-author', 'stage-canvas', 'stage-image', 'audio-preview', 'stage-audio', 'audio-loop', 'stage-empty', 'stage-label',
  'fit', 'zoom-in', 'zoom-out', 'rotate', 'wireframe', 'texture-tools', 'texture-variant', 'animation-tools', 'animation', 'animation-in-place', 'play', 'model-stats',
  'view-options', 'lighting', 'part-tools', 'preview-part', 'color-source',
  'selected-name', 'decision', 'note', 'save-note', 'notice', 'file-tabs', 'model-textures', 'file-search', 'file-list',
  'license', 'fab-link', 'source-link', 'native-file-detail', 'fab-unreal-import', 'blueprint-models',
  'fab-mode', 'open-folder', 'demo-mode', 'folder-tools', 'folder-root', 'rescan-folder', 'folder-dialog', 'folder-form',
  'folder-path', 'folder-pick', 'folder-status', 'folder-cancel', 'folder-submit', 'library-title', 'category-wrap',
  'folder-browser', 'add-folder', 'remove-folder',
  'manual-texture', 'manual-material', 'manual-search', 'manual-image', 'manual-apply', 'manual-status',
  'folder-category', 'new-folder-category', 'model-category-tools', 'model-category', 'new-model-category',
  'save-model-category', 'model-category-status',
].map(id => [id, $(id)]))
const filePageSize = 65
const state = { packs: [], marks: {}, active: null, file: null, candidates: false, kind: 'model',
  limit: filePageSize, load: 0, packLoad: 0, folder: null }
const fab = { packs: [], marks: {}, selection: null }
const { localFolders, userFolders, savedFolders, saveFolders, registerFolder, restoreFolders, fetchPack, modelResources } =
  createFolderCatalog(localStorage)
const classification = createClassification(localStorage)
const { folderCategory, modelCategory, categoryLabel, fillCategories, categoryValue } = classification
const viewerRelations = mountViewerRelations($('viewer-relations'), { json, post, openPreview: openIndexedPreview })
const fabUnrealImport = mountFabUnrealImport(ui['fab-unreal-import'], ui.notice, {
  state, stage: path => indexed.stageFolderProcessing(path, 'quick'),
})
let localSelection
let stage
let pendingSave = false
let imageZoom = 1
let imageObjectUrl
let openingFolder = false
const activeFolders = () => state.folder?.demo || state.folder?.indexed ? [state.folder] : userFolders()
const localMarks = () => Object.assign({}, ...activeFolders().map(folder => folder.marks))
const combinedImages = () => activeFolders().flatMap(folder => folder.images)
const localGroupId = (folder, group) => folder.key + '.' + group
const imageId = file => file.selectionId ?? file.id

function imageLabel(file) {
  const folder = file.selectionId && localFolders.get(file.selectionId.split('.')[0])
  const path = folder ? folder.name + ' / ' + file.path : file.displayPath ?? file.path
  return isDataMap(file) ? path + tr(' · карта данных', ' · data map') : path
}

function manualImages() {
  return state.folder ? combinedImages() : state.active?.files.filter(localTextures) ?? []
}

function manualTextureScope() {
  return state.folder ?? { key: 'fab.' + state.active.id }
}

const thumbnails = new ModelThumbnails(ui['pack-list'])
const audioPreview = createAudioPreview({ container: ui['audio-preview'], audio: ui['stage-audio'], repeat: ui['audio-loop'] }, () => {
  state.previewFailed = true
  status(() => tr('Не удалось воспроизвести звук. Исходник доступен справа.', 'Audio playback failed. The source file is available in the details panel.'))
})
const categoryMatches = (pack, file) => !ui.category.value || (file.kind === 'model' && modelCategory(pack, file) === ui.category.value)
const eligibleFile = (pack, file) => categoryMatches(pack, file) &&
  (!state.candidates || state.marks[fileReviewKey(pack, file.id)]?.status === 'candidate')

function persistCategories() {
  classification.persistCategories()
  fillCategories(ui.category, () => tr('Все категории', 'All categories'), false)
}

function modelCategoryControls() {
  const show = state.active && state.file?.kind === 'model' && !state.folder?.indexed
  ui['model-category-tools'].hidden = !show
  ui['new-model-category'].hidden = true
  ui['new-model-category'].value = ''
  showViewerText(ui['model-category-status'], '')
  if (!show) return
  const category = folderCategory(state.active)
  fillCategories(ui['model-category'], () => tr('По умолчанию · ', 'Default · ') + categoryLabel(category), true)
  ui['model-category'].value = classification.modelOverride(fileReviewKey(state.active, state.file.id)) ?? ''
}

const currentMark = () => state.active && state.file ? state.marks[fileReviewKey(state.active, state.file.id)] : null
const chosen = () => Object.values(state.marks).filter(mark => mark.status === 'candidate')
async function thumbnailInput(pack, category, candidateIds) {
  const data = await fetchPack(pack)
  const folder = localFolders.get(pack.folderKey)
  let models = data.files.filter(file => file.kind === 'model' &&
    (!category || modelCategory(pack, file) === category) && (!candidateIds || candidateIds.includes(file.id)))
  const visual = models.filter(file => !isCollisionFile(file) && (file.preview || file.convertible))
  if (visual.length) models = visual
  const eligible = models.filter(file => file.preview)
  const byId = new Map(eligible.map(file => [file.id, file]))
  const candidates = (pack.previewFiles ?? []).map(id => byId.get(id)).filter(Boolean)
  const sorted = eligible.filter(file => !candidates.includes(file)).sort((a, b) => a.size - b.size)
  candidates.push(...sorted.slice(0, 4 - candidates.length))
  if (folder) candidates.push(...models.filter(file => file.convertible && !file.preview)
    .sort((a, b) => a.size - b.size).slice(0, 4))
  return { files: candidates, resources: modelResources(folder, data.files),
    unityMaterials: data.unityMaterials, prepare: file => ensurePreview(file, folder, pack) }
}

function updateTabs() {
  pressed(ui['fab-mode'], !state.folder)
  pressed(ui['open-folder'], Boolean(state.folder && !state.folder.demo && !state.folder.indexed))
  pressed(ui['demo-mode'], Boolean(state.folder?.demo))
  ui['all-packs'].setAttribute('aria-pressed', String(!state.candidates))
  ui['candidate-packs'].setAttribute('aria-pressed', String(state.candidates))
  showViewerText(ui['candidate-count'], () => viewerCount(chosen().length))
  const relatedCount = state.related?.size ?? state.file?.relatedTextures?.length ?? 0
  const relatedButton = ui['model-textures']
  relatedButton.hidden = !relatedCount
  showViewerText(relatedButton, () => tr('Текстуры модели · ', 'Model textures · ') + viewerCount(relatedCount))
  pressed(relatedButton, Boolean(state.related))
  for (const button of ui['file-tabs'].querySelectorAll('button')) {
    if (button.dataset.kind === 'audio') button.hidden = !state.active?.files.some(canPreviewAudio)
    button.setAttribute('aria-pressed', String(!state.related && button.dataset.kind === state.kind))
    button.disabled = Boolean(ui.category.value) && button.dataset.kind !== 'model'
  }
}

function renderPacks() {
  const visible = renderPackList({ ui, state, localFolders, classification, categoryMatches, thumbnails, thumbnailInput })
  updateTabs()
  return visible
}

function renderFiles(revealSelection = false) {
  renderFileList({ ui, state, eligibleFile, classification, pageSize: filePageSize }, revealSelection)
  updateTabs()
}

function status(text) {
  ui['stage-empty'].hidden = !text
  showViewerText(ui['stage-empty'].firstElementChild, text)
}

function pressed(button, value) {
  button.setAttribute('aria-pressed', String(value))
}

function enableZoom(enabled) {
  ui.fit.disabled = ui['zoom-in'].disabled = ui['zoom-out'].disabled = !enabled
}

function setImageZoom(scale) {
  imageZoom = Math.max(.4, Math.min(8, scale))
  ui['stage-image'].style.transform = `scale(${imageZoom})`
}

function zoom(inward) {
  if (ui['stage-image'].hidden) stage?.zoom(inward)
  else setImageZoom(imageZoom * (inward ? 1.25 : .8))
}

function renderDecision() {
  const mark = currentMark()
  const disabled = !state.file || pendingSave || Boolean(state.folder?.indexed)
  for (const button of ui.decision.querySelectorAll('button')) {
    button.disabled = disabled
    pressed(button, mark?.status === button.dataset.status)
  }
  ui.note.disabled = disabled
  ui['save-note'].disabled = disabled
}

function showLicense(pack) {
  if (state.folder) {
    showViewerText(ui.license, () => tr('Локальные файлы', 'Local files'))
    ui.license.title = ''
    ui['fab-link'].hidden = true
    return
  }
  showViewerText(ui.license, () => {
    const values = [pack.license || tr('Лицензия требует проверки', 'License requires review')]
    if (pack.noAI === true) values.push('NoAI')
    if (pack.noAI === null) values.push(tr('NoAI не указан в каталоге', 'NoAI is unspecified in the catalog'))
    return values.join(' · ')
  })
  ui.license.title = pack.restrictions?.join('\n') || ''
  ui['fab-link'].hidden = !/^https:\/\/(?:www\.)?fab\.com\//i.test(pack.url)
  if (!ui['fab-link'].hidden) ui['fab-link'].href = pack.url
}

function rememberLocation() {
  if (state.folder?.indexed) {
    history.replaceState(null, '', location.pathname)
    return
  }
  const query = new URLSearchParams()
  if (state.folder) query.set('folder', state.folder.id)
  if (state.active) query.set('pack', state.active.groupId ?? state.active.id)
  if (state.file) query.set('file', state.file.id)
  history.replaceState(null, '', query.size ? '?' + query : location.pathname)
  if (!state.folder && state.active) fab.selection = { pack: state.active.id, file: state.file?.id }
  if (state.folder && !state.folder.demo && state.active) localSelection = { pack: state.active.id, file: state.file?.id }
}

function renderManualImages() {
  if (!state.active || !stage) return
  const index = Number(ui['manual-material'].value)
  const current = stage.manualTexture(index)
  const filter = normalize(ui['manual-search'].value)
  const allImages = manualImages().sort((a, b) => imageLabel(a).localeCompare(imageLabel(b), 'ru', { numeric: true }))
  const images = allImages.filter(file => normalize(imageLabel(file)).includes(filter))
  const items = images.slice(0, 120)
  if (current && !items.some(file => imageId(file) === current)) {
    const selected = allImages.find(file => imageId(file) === current)
    if (selected) items.unshift(selected)
  }
  const bound = stage.automaticTexture(index)
  const automatic = bound && allImages.find(file =>
    bound === file.url || bound === new URL(file.url, location.origin).href)
  ui['manual-image'].replaceChildren(viewerOption(() => tr('Автоматическая привязка', 'Automatic binding'), ''),
    ...items.map(file => viewerOption(() => imageLabel(file), imageId(file))))
  showViewerTitle(ui['manual-image'], () => automatic
    ? tr('Автоматическая карта · ', 'Automatic map · ') + imageLabel(automatic)
    : tr('Карта цвета материала', 'Material color map'))
  ui['manual-image'].value = current
  showViewerText(ui['manual-status'], () => images.length > 120 ? tr('Уточните имя или путь, чтобы увидеть остальные карты.', 'Narrow your search by name or path to see the remaining maps.') : '')
}

async function restoreManualTextures(file) {
  const images = manualImages()
  if (!images.length || !stage.manualMaterials.length) return false
  const scope = manualTextureScope()
  const maps = scope.maps ?? readLocal(localStorage, scope, 'textures')
  const lookup = new Map(images.map(image => [imageId(image), image]))
  await Promise.all(stage.manualMaterials.map(async (_, index) => {
    const remembered = maps[markKey(file.id, index)]
    const image = lookup.get(remembered) ?? lookup.get(scope.key + '.' + remembered)
    if (image) await stage.setManualTexture(index, image).catch(() => {})
  }))
  return true
}

function renderColorSource() {
  const colors = stage?.parts?.colorSummary()
  if (!colors) return
  showViewerText(ui['color-source'], () => {
    const sources = [
      colors.maps && tr(`с текстурой ${viewerCount(colors.maps)}`, `textured ${viewerCount(colors.maps)}`),
      colors.vertices && tr(`цвет вершин ${viewerCount(colors.vertices)}`, `vertex colors ${viewerCount(colors.vertices)}`),
      colors.flat && tr(`без цветовой карты ${viewerCount(colors.flat)}`, `without a color map ${viewerCount(colors.flat)}`),
    ].filter(Boolean)
    const missing = colors.missing.length ? tr(' · Исходные карты недоступны: ', ' · Source maps unavailable: ') +
      colors.missing.join(', ') : ''
    return tr('Материалы · ', 'Materials · ') + sources.join(' · ') + missing
  })
  ui['color-source'].hidden = !(colors.maps || colors.vertices || colors.flat)
  ui['color-source'].title = colors.missing.join('\n')
}

function renderTextureVariants() {
  const variant = stage?.variant
  ui['texture-tools'].hidden = !variant
  if (!variant) return
  ui['texture-variant'].replaceChildren(...variant.files.map((file, index) => viewerOption(
    () => file.originalFbx ? tr('Исходная (FBX)', 'Original (FBX)') : file.name, String(index))))
  ui['texture-variant'].value = String(variant.index)
}

function modelStats(result, file) {
  const stats = result.skeletonOnly ? [tr('Скелет', 'Skeleton'), viewerQuantity(result.boneCount, 'кость', 'кости', 'костей', 'bone', 'bones')] : []
  if (isCollisionFile(file)) stats.push(tr('Коллизионная геометрия', 'Collision geometry'))
  if (result.meshes) stats.push(viewerQuantity(result.meshes, 'меш', 'меша', 'мешей', 'mesh', 'meshes'),
    viewerQuantity(result.triangles, 'треугольник', 'треугольника', 'треугольников', 'triangle', 'triangles'))
  if (result.points) stats.push(viewerQuantity(result.points, 'точка', 'точки', 'точек', 'point', 'points'))
  if (result.lines) stats.push(viewerQuantity(result.lines, 'объект с линиями', 'объекта с линиями', 'объектов с линиями', 'line object', 'line objects'))
  if (result.clips.length) stats.push(viewerQuantity(result.clips.length, 'анимация', 'анимации', 'анимаций', 'animation', 'animations'))
  if (file.previewPlaceholderMaterial) stats.push(tr('UE Viewer выгрузил геометрию с заглушкой материала. Клипов в файле нет.',
    'UE Viewer exported geometry with a placeholder material. The file has no clips.'))
  return stats.join(' · ')
}

async function selectFile(file, { assetId, transitioning = false } = {}) {
  state.packLoad++
  const load = ++state.load
  state.actorXLoad?.abort()
  state.actorXLoad = null
  state.nativeLoad?.abort()
  state.nativeLoad = null
  ui['native-file-detail'].hidden = true
  ui['blueprint-models'].hidden = true
  ui['blueprint-models'].replaceChildren()
  state.file = file
  fabUnrealImport.select(file)
  if (transitioning) viewerRelations.hide()
  else viewerRelations.select(file && state.folder?.indexed ? {
    id: assetId, key: state.folder.id + '/' + file.id, name: file.name,
  } : null)
  state.previewFailed = false
  rememberLocation()
  stage?.clear()
  audioPreview.clear()
  ui['stage-image'].hidden = true
  ui['stage-image'].onload = ui['stage-image'].onerror = null
  ui['stage-image'].removeAttribute('src')
  if (imageObjectUrl) URL.revokeObjectURL(imageObjectUrl)
  imageObjectUrl = null
  setImageZoom(1)
  ui['stage-canvas'].hidden = true
  ui['view-options'].hidden = ui['part-tools'].hidden = ui['color-source'].hidden = true
  ui['texture-tools'].hidden = true
  ui['manual-texture'].hidden = true
  ui['manual-texture'].open = false
  ui['manual-apply'].disabled = false
  ui['animation-tools'].hidden = true
  showViewerText(ui['model-stats'], '')
  showViewerText(ui.notice, '')
  showViewerText(ui['selected-name'], () => file?.name ?? tr('Выберите файл', 'Select a file'))
  ui['selected-name'].title = file?.displayPath ?? ''
  if (isCollisionFile(file)) {
    const visual = visualModelFor(file, state.active.files)
    if (visual) {
      const open = viewerLabel('button', 'control collision-link', () => tr('Открыть модель', 'Open model'))
      open.type = 'button'
      open.title = visual.name
      open.addEventListener('click', () => {
        state.kind = 'model'
        void selectFile(visual)
      })
      ui['selected-name'].append(document.createElement('br'), open)
    }
  }
  modelCategoryControls()
  ui.note.value = currentMark()?.note ?? ''
  ui['stage-label'].hidden = !file
  showViewerText(ui['stage-label'], () => {
    if (!file) return ''
    const base = file.ext.toUpperCase() + ' · ' + sizeLabel(file.size, viewerLocale())
    if (!file.previewDimensions) return base
    const { width, height } = file.previewDimensions
    return base + tr(' · Предпросмотр ', ' · Preview ') + width + ' × ' + height
  })
  ui['source-link'].hidden = !file
  if (file) {
    ui['source-link'].href = file.url
    ui['source-link'].download = file.name
  }
  enableZoom(false)
  ui.rotate.disabled = ui.wireframe.disabled = true
  for (const button of [ui.rotate, ui.wireframe, ui.play]) pressed(button, false)
  showViewerText(ui.play, () => tr('Пуск', 'Play'))
  renderFiles(true)
  renderDecision()
  if (!file) return status(() => state.folder ? tr('В папке нет подходящих файлов.', 'No matching files in this folder.') : tr('В этом наборе нет выбранного файла.', 'No file is selected in this pack.'))
  if (isUnrealSourceFile(file)) {
    const controller = state.nativeLoad = new AbortController()
    status(() => tr('Читаю ресурс Unreal…', 'Reading Unreal asset…'))
    let result
    try {
      result = await readUnrealPreview(file, state.folder, state.active, controller.signal)
    } catch (error) {
      if (load === state.load) status(() => errorText(error))
      return
    }
    if (load !== state.load) return
    state.nativeLoad = null
    if (!result.blob) {
      if (result.blueprint && !showBlueprintMeshes(ui['blueprint-models'], result.blueprint, state.active.files,
        asset => {
          ui['file-search'].value = ''
          state.kind = 'all'
          void selectFile(asset)
        })) {
        return status(() => tr('Blueprint Unreal. Связанные модели в этом наборе не найдены.',
          'Unreal Blueprint. No referenced models were found in this pack.'))
      }
      const levelActor = /(?:^|\/)__externalactors__\//i.test(file.displayPath ?? file.path ?? '')
      return status(() => unrealPreviewMessage({ ...result, levelActor }))
    }
    const preview = imageObjectUrl = URL.createObjectURL(result.blob)
    const kind = result.format === 'glb' ? 'model' : result.format === 'png' ? 'image' : 'audio'
    file = { ...file, kind, preview, previewFormat: result.format, ...(kind === 'audio' && { ext: result.format }) }
    if (kind === 'model') {
      ui['native-file-detail'].hidden = false
      showViewerText(ui['native-file-detail'], () => tr(
        'Геометрия из Unreal. Исходные материалы можно восстановить при импорте набора.',
        'Geometry from Unreal. Use pack import to recover supported source materials.'))
    }
  }
  if (audioPreview.show(file)) return status('')
  if (file.kind === 'image' && file.previewIssue === 'unity-texture-preview-unavailable') {
    return status(() => tr('Уменьшенная копия недоступна. Полное изображение доступно справа.', 'Thumbnail unavailable. The full image is available in the details panel.'))
  }
  if (file.kind === 'image' && (file.preview || decodedImages.has(file.ext))) {
    let preview = file.preview
    if (!preview) {
      status(() => tr('Загружаю текстуру…', 'Loading texture…'))
      try {
        const url = await decodedImageUrl(file)
        if (load !== state.load) { URL.revokeObjectURL(url); return }
        preview = imageObjectUrl = url
      } catch (error) {
        if (load === state.load) {
          state.previewFailed = true
          status(() => {
            const detail = error?.viewerMessage?.() ?? tr('Не удалось открыть изображение.', 'Could not open the image.')
            const separator = detail.endsWith('.') ? '' : '.'
            return detail + separator + tr(' Исходник доступен справа.', ' The source file is available in the details panel.')
          })
        }
        return
      }
    }
    status('')
    const image = ui['stage-image']
    image.alt = file.name
    image.hidden = false
    image.onload = () => { if (load === state.load) enableZoom(true) }
    image.onerror = () => {
      if (load !== state.load) return
      state.previewFailed = true
      status(() => tr('Изображение не открылось. Исходник доступен справа.', 'Could not open the image. The source file is available in the details panel.'))
    }
    image.src = preview
    return
  }
  let modelFile = file
  if (file.ext === 'spp') {
    const companion = painterCompanion(file, state.folder?.resources ?? state.active.files)
    const controller = state.nativeLoad = new AbortController()
    let result
    status(() => tr('Читаю проект Substance 3D Painter…', 'Reading the Substance 3D Painter project…'))
    try {
      result = await readPainterProject(file, state.folder, state.active, controller.signal, !companion)
    } catch (error) {
      if (load === state.load) status(() => errorText(error))
      return
    }
    if (load !== state.load) return
    state.nativeLoad = null
    if (!result.project) return status(() => painterError(result.code))
    ui['native-file-detail'].hidden = false
    showViewerText(ui['native-file-detail'], () => painterSummary(result.project, result.blob))
    if (companion) modelFile = companion
    else if (result.blob) {
      const preview = imageObjectUrl = URL.createObjectURL(result.blob)
      modelFile = { ...file, kind: 'model', preview, previewFormat: 'glb' }
    } else return status(() => painterInstructions(file))
  } else if (['sbs', 'sbsar'].includes(file.ext)) {
    return status(() => painterInstructions(file))
  }
  if (modelFile.kind !== 'model' || (!modelFile.preview && !modelFile.convertible)) {
    return status(() => file.previewIssue ? tr('Не удалось создать GLB-превью. Исходник доступен справа.', 'Could not create a GLB preview. The source file is available in the details panel.') :
      tr('Для этого файла нет браузерного предпросмотра. Исходник доступен справа.', 'A browser preview is unavailable for this file. The source file is available in the details panel.'))
  }
  try {
    let preview = modelFile
    if (modelFile.convertible && !modelFile.preview) {
      status(() => tr('Blender готовит предпросмотр…', 'Blender is preparing a preview…'))
      try { preview = await ensurePreview(modelFile, state.folder, state.active) }
      catch (error) {
        if (load === state.load) {
          state.previewFailed = true
          status(() => errorText(error))
        }
        return
      }
      if (load !== state.load) return
    }
    ui['stage-canvas'].hidden = false
    stage ??= new ModelStage(ui['stage-canvas'])
    stage.setInPlace(ui['animation-in-place'].checked)
    stage.resize()
    status(() => tr('Загружаю модель…', 'Loading model…'))
    if (preview.actorXPreview) {
      const controller = state.actorXLoad = new AbortController()
      preview = await withActorXPreview(preview, state.folder, controller.signal)
      if (load !== state.load) return
      state.actorXLoad = null
    }
    const result = await stage.load(preview, modelResources(state.folder, state.active.files), state.active.unityMaterials)
    if (load !== state.load || !result) return
    if (result.empty) return status(() => tr('В файле нет видимой геометрии. Исходник доступен справа.', 'No visible geometry. The source file is available in the details panel.'))
    const manual = await restoreManualTextures(file)
    if (load !== state.load) return
    status('')
    enableZoom(true)
    ui.rotate.disabled = false
    ui.wireframe.disabled = result.skeletonOnly
    ui['view-options'].hidden = result.skeletonOnly
    if (result.parts.length > 1) {
      ui['preview-part'].replaceChildren(viewerOption(() => tr('Вся модель', 'Entire model'), ''),
        ...result.parts.map((optionName, index) => viewerOption(optionName, String(index))))
      ui['part-tools'].hidden = false
    }
    renderColorSource()
    showViewerText(ui['model-stats'], () => modelStats(result, file))
    renderTextureVariants()
    if (manual) {
      ui['manual-material'].replaceChildren(...stage.manualMaterials.map((material, index) =>
        viewerOption(() => (index + 1) + '. ' + (material.name || tr('Материал', 'Material')), String(index))))
      ui['manual-search'].value = ''
      renderManualImages()
      ui['manual-texture'].hidden = false
    }
    if (result.clips.length) {
      ui.animation.replaceChildren(...result.clips.map((clip, index) => {
        const item = viewerLabel('option', '', () => clip.name || tr('Анимация ', 'Animation ') + (index + 1))
        item.value = String(index)
        return item
      }))
      ui['animation-tools'].hidden = false
    }
  } catch (error) {
    if (load !== state.load) return
    state.previewFailed = true
    console.error(error)
    status(() => tr('3D-предпросмотр недоступен. Исходник можно открыть из локальной папки.', '3D preview unavailable. Open the source file from its local folder.'))
  }
}

async function selectPack(id, fileId, assetId) {
  const request = ++state.packLoad
  if (state.active?.id === id && !fileId && state.file && eligibleFile(state.active, state.file)) return
  try {
    const summary = state.packs.find(pack => pack.id === id)
    const folder = summary?.folderKey && localFolders.get(summary.folderKey)
    if (!summary) return
    const raw = await fetchPack(summary)
    if (request !== state.packLoad) return
    const pack = { ...raw, ...summary, files: raw.files }
    if (folder) {
      state.folder = folder
      showViewerText(ui['folder-root'], folder.root)
      ui['folder-root'].title = folder.root
    }
    state.active = pack
    state.related = null
    state.limit = filePageSize
    ui['file-list'].scrollTop = 0
    ui['file-search'].value = ''
    showViewerText(ui['pack-category'], () => categoryLabel(pack.category))
    showViewerText(ui['pack-title'], pack.title)
    showViewerText(ui['pack-author'], () => [pack.author, pack.models ? tr('3D-файлы: ', '3D files: ') + viewerCount(pack.models) : null].filter(Boolean).join(' · '))
    showLicense(pack)
    renderPacks()
    const eligible = pack.files.filter(item => eligibleFile(pack, item))
    const preferred = eligible.find(item => item.id === pack.defaultFile)
    const file = eligible.find(item => item.id === fileId) ??
      (preferred && !isCollisionFile(preferred) ? preferred : undefined) ??
      eligible.find(item => item.kind === 'model' && !isCollisionFile(item)) ?? preferred ?? eligible[0]
    state.kind = 'all'
    if (ui.category.value) state.kind = 'model'
    else if (!state.candidates && canPreviewAudio(file)) state.kind = 'audio'
    else if (!state.candidates && file && !isCollisionFile(file) && ['model', 'image'].includes(file.kind)) state.kind = file.kind
    await selectFile(file ?? null, { assetId: file?.id === fileId ? assetId : undefined })
  } catch (error) {
    if (request === state.packLoad) {
      if (state.file) showViewerText(ui.notice, () => errorText(error))
      else {
        viewerRelations.select(null)
        status(() => errorText(error))
      }
    }
  }
}

async function saveReview(statusValue) {
  if (!state.file || !state.active || pendingSave) return
  const key = fileReviewKey(state.active, state.file.id)
  const folder = state.folder
  const pack = state.active
  const file = state.file
  pendingSave = true
  renderDecision()
  try {
    if (folder) {
      const entries = { ...folder.marks }
      const note = ui.note.value.trim()
      if (note || statusValue) entries[key] = { packId: fileReviewPack(pack, file.id), file: file.path, status: statusValue, note }
      else delete entries[key]
      localStorage.setItem(storageKey(folder, 'review'), JSON.stringify(entries))
      folder.marks = entries
      state.marks = localMarks()
    } else {
      const result = await json('/api/review', post({ pack: pack.id, file: file.id, status: statusValue, note: ui.note.value }))
      fab.marks = result.entries
      if (state.folder) return
      state.marks = fab.marks
    }
    if (state.file && key === fileReviewKey(state.active, state.file.id)) showViewerText(ui.notice, () => tr('Сохранено локально', 'Saved locally'))
    if (state.candidates) refreshCategoryResults()
    else {
      renderPacks()
      renderFiles()
    }
  } catch (error) {
    showViewerText(ui.notice, () => errorText(error))
  } finally {
    pendingSave = false
    renderDecision()
  }
}

async function activateCatalog(folder, selection = {}) {
  state.folder = folder
  state.packs = folder ? activeFolders().flatMap(root => root.packs.map(pack => ({
    ...pack, id: localGroupId(root, pack.id), groupId: pack.id, folderKey: root.key,
    ...(pack.originalFiles && { originalGroup: localGroupId(root, pack.originalGroup), originalFiles: new Set(pack.originalFiles) }),
  }))) : fab.packs
  state.marks = folder ? localMarks() : fab.marks
  state.candidates = false
  state.active = null
  state.related = null
  void selectFile(null, { transitioning: Boolean(folder?.indexed && selection.assetId) })
  ui.search.value = ''
  updateSearchHint()
  showViewerText(ui['library-title'], () => folder?.demo ? tr('Демобиблиотека', 'Demo library') : folder?.indexed ? tr('Папка из индекса', 'Indexed folder') : folder ? tr('Папки', 'Folders') : tr('Наборы', 'Asset packs'))
  ui['folder-tools'].hidden = !folder || folder.demo || folder.indexed
  showViewerText(ui['folder-root'], folder?.root ?? '')
  ui['folder-root'].title = folder?.root ?? ''
  ui['category-wrap'].hidden = false
  fillCategories(ui.category, () => tr('Все категории', 'All categories'), false)
  ui.category.value = ''
  const total = state.packs.reduce((sum, pack) => sum + pack.models, 0)
  topbar.show({ models: total, packs: state.packs.length, roots: folder ? activeFolders().length : null })
  renderPacks()
  const first = state.packs.find(pack => pack.originalGroup === selection.pack && pack.originalFiles?.has(selection.file)) ??
    state.packs.find(pack => pack.id === selection.pack) ??
    (folder ? state.packs.find(pack => pack.folderKey === folder.key) : undefined) ?? state.packs[0]
  if (first?.id) await selectPack(first.id, selection.file, selection.assetId)
  else {
    viewerRelations.select(null)
    showViewerText(ui['pack-category'], () => folder ? tr('Локальная папка', 'Local folder') : tr('Обзор', 'Overview'))
    showViewerText(ui['pack-title'], () => folder ? tr('Папка ассетов', 'Asset folder') : tr('Библиотека ассетов', 'Asset library'))
    showViewerText(ui['pack-author'], '')
    showViewerText(ui.license, '')
    ui['fab-link'].hidden = true
    status(() => folder ? tr('В папке нет подходящих файлов. Можно выбрать другую папку.', 'No matching files. Choose another folder.') : tr('Откройте локальную папку с ассетами.', 'Open a local asset folder.'))
  }
}

function busyFolder(busy) {
  openingFolder = busy
  for (const name of ['folder-cancel', 'folder-submit', 'folder-path', 'folder-pick', 'rescan-folder']) ui[name].disabled = busy
}

async function openPath(path, rescan = false) {
  if (openingFolder) return
  busyFolder(true)
  const previousFolder = state.folder?.id
  const selected = rescan ? { pack: state.active?.id, file: state.file?.id } : {}
  const message = rescan ? ui.notice : ui['folder-status']
  showViewerText(message, () => tr('Сканирую папку…', 'Scanning folder…'))
  try {
    const category = rescan ? '' : categoryValue(ui['folder-category'], ui['new-folder-category'])
    const info = await json('/api/folder', post({ path }))
    if (rescan && state.folder?.id !== previousFolder) return
    const folder = registerFolder(info)
    if (category) classification.setFolderCategory(folder.key, category)
    persistCategories()
    saveFolders()
    if (ui['folder-dialog'].open) ui['folder-dialog'].close()
    await activateCatalog(folder, selected)
  } catch (error) {
    showViewerText(message, () => errorText(error))
  } finally {
    busyFolder(false)
  }
}

ui['fab-mode'].addEventListener('click', () => {
  if (state.folder) void activateCatalog(null, fab.selection ?? {})
})
function showFolderDialog() {
  ui['folder-path'].value = state.folder && !state.folder.demo ? state.folder.root : ''
  ui['folder-browser'].hidden = true
  fillCategories(ui['folder-category'], () => tr('Выбрать позже', 'Choose later'), true)
  ui['folder-category'].value = ''
  ui['new-folder-category'].value = ''
  ui['new-folder-category'].hidden = true
  showViewerText(ui['folder-status'], '')
  ui['folder-dialog'].showModal()
}
ui['open-folder'].addEventListener('click', async () => {
  const entering = !state.folder || state.folder.demo || state.folder.indexed
  if (entering && !userFolders().length && savedFolders().length) await restoreFolders()
  if (entering && userFolders().length) return activateCatalog(userFolders()[0], localSelection)
  showFolderDialog()
})
ui['demo-mode'].addEventListener('click', async () => {
  if (state.folder?.demo || ui['demo-mode'].disabled) return
  ui['demo-mode'].disabled = true
  try {
    const info = await json('/api/demo', post({}))
    await activateCatalog(registerFolder(info))
  } catch (error) {
    showViewerText(ui.notice, () => errorText(error))
  } finally {
    ui['demo-mode'].disabled = false
  }
})
async function openIndexedPreview({ folder: info, groupId, fileId, assetId }) {
  const folder = registerFolder(info, true)
  await activateCatalog(folder, { pack: localGroupId(folder, groupId), file: fileId, assetId })
}
const indexed = mountIndex({ json, post,
  currentFolder: () => state.folder?.demo ? null : state.folder?.root,
  openPreview: openIndexedPreview,
  openDefold: ({ project, collections }) => projects.open({ id: project.id, collectionId: collections[0]?.id }),
})
mountDesktopDrop(window.assetViewerDesktop, {
  library: ([path]) => indexed.stageLibrary(path),
  local: ([path]) => {
    if (openingFolder) return false
    if (!ui['folder-dialog'].open) showFolderDialog()
    ui['folder-path'].value = path
    ui['folder-browser'].hidden = true
    showViewerText(ui['folder-status'], '')
    ui['folder-path'].focus()
    return true
  },
  packages: indexed.stagePackages,
  'package-search': ([path]) => indexed.stagePackageSearch(path),
  source: ([path]) => indexed.stageFolderProcessing(path, 'source'),
  destination: ([path]) => indexed.stageFolderProcessing(path, 'destination'),
  quick: ([path]) => indexed.stageFolderProcessing(path, 'quick'),
})
const projects = mountProjects({ json, post, openAsset: indexed.inspect, openPreview: openIndexedPreview })
const assistant = mountAssistant({ json, post, openIndex: indexed.open, openAsset: indexed.inspect,
  openPreview: openIndexedPreview, openProjects: projects.open })
const queue = mountProcessingQueue({ json, post, openAsset: indexed.inspect })
mountSystemSettings({ json, post })
mountDashboard({ json, openIndex: indexed.open, openQueue: queue.open,
  openProjects: projects.open, openAssistant: assistant.open, openDemo: () => ui['demo-mode'].click() })
ui['add-folder'].addEventListener('click', showFolderDialog)
ui['remove-folder'].addEventListener('click', () => {
  if (!state.folder) return
  localFolders.delete(state.folder.key)
  saveFolders()
  const next = userFolders()[0]
  void activateCatalog(next ?? null, next ? {} : fab.selection ?? {})
})
ui['folder-form'].addEventListener('submit', event => {
  event.preventDefault()
  void openPath(ui['folder-path'].value)
})
ui['folder-cancel'].addEventListener('click', () => ui['folder-dialog'].close())
ui['folder-dialog'].addEventListener('cancel', event => { if (openingFolder) event.preventDefault() })
async function browsePath(path) {
  if (openingFolder) return
  busyFolder(true)
  showViewerText(ui['folder-status'], () => tr('Открываю список папок…', 'Opening folder list…'))
  try {
    const folder = await json('/api/folder/browse', post({ path }))
    ui['folder-path'].value = folder.path
    const items = folder.parent ? [{ parent: true, path: folder.parent }, ...folder.directories] : folder.directories
    const buttons = document.createDocumentFragment()
    for (const item of items) {
      const button = item.parent
        ? viewerLabel('button', 'control', () => tr('↑ На уровень выше', '↑ Parent folder'))
        : label('button', 'control', item.name)
      button.type = 'button'
      button.dataset.path = item.path
      buttons.append(button)
    }
    if (!items.length) buttons.append(viewerLabel('p', 'notice', () => tr('Вложенных папок нет.', 'No subfolders.')))
    ui['folder-browser'].replaceChildren(buttons)
    ui['folder-browser'].hidden = false
    showViewerText(ui['folder-status'], '')
  } catch (error) {
    showViewerText(ui['folder-status'], () => errorText(error))
  } finally {
    busyFolder(false)
  }
  if (!ui['folder-browser'].hidden) ui['folder-browser'].querySelector('button')?.focus()
}
ui['folder-pick'].addEventListener('click', async () => {
  if (!window.assetViewerDesktop) return browsePath(ui['folder-path'].value)
  try {
    const path = await window.assetViewerDesktop.chooseFolder()
    if (path) ui['folder-path'].value = path
  } catch (error) {
    showViewerText(ui['folder-status'], () => errorText(error))
  }
})
ui['folder-path'].addEventListener('input', () => { ui['folder-browser'].hidden = true })
ui['folder-browser'].addEventListener('click', event => {
  const button = event.target.closest('[data-path]')
  if (button) void browsePath(button.dataset.path)
})
ui['rescan-folder'].addEventListener('click', () => { if (state.folder) void openPath(state.folder.root, true) })
for (const [select, input] of [[ui['folder-category'], ui['new-folder-category']], [ui['model-category'], ui['new-model-category']]]) {
  select.addEventListener('change', () => {
    input.hidden = select.value !== newCategory
    if (!input.hidden) input.focus()
  })
}
ui['save-model-category'].addEventListener('click', () => {
  const pack = state.active
  const file = state.file
  if (!pack || file?.kind !== 'model') return
  try {
    const selected = categoryValue(ui['model-category'], ui['new-model-category'])
    const key = fileReviewKey(pack, file.id)
    classification.setModelCategory(key, selected)
    persistCategories()
    modelCategoryControls()
    showViewerText(ui['model-category-status'], () => tr('Категория сохранена.', 'Category saved.'))
    refreshCategoryResults()
  } catch (error) {
    showViewerText(ui['model-category-status'], () => errorText(error))
  }
})
ui['manual-search'].addEventListener('input', renderManualImages)
ui['manual-material'].addEventListener('change', renderManualImages)
ui['manual-apply'].addEventListener('click', async () => {
  if (!state.active || !state.file || !stage) return
  const load = state.load
  const scope = manualTextureScope()
  const index = Number(ui['manual-material'].value)
  const key = markKey(state.file.id, index)
  const file = manualImages().find(image => imageId(image) === ui['manual-image'].value)
  ui['manual-apply'].disabled = true
  try {
    await stage.setManualTexture(index, file)
    if (load !== state.load) return
    const maps = { ...(scope.maps ?? readLocal(localStorage, scope, 'textures')) }
    if (file) maps[key] = imageId(file)
    else delete maps[key]
    localStorage.setItem(storageKey(scope, 'textures'), JSON.stringify(maps))
    if (state.folder) state.folder.maps = maps
    renderManualImages()
    renderTextureVariants()
    renderColorSource()
    showViewerText(ui['manual-status'], () => file ? tr('Текстура применена.', 'Texture applied.') : tr('Восстановлена автоматическая привязка.', 'Automatic binding restored.'))
  } catch (error) {
    if (load === state.load) showViewerText(ui['manual-status'], () => errorText(error))
  } finally {
    if (load === state.load) ui['manual-apply'].disabled = false
  }
})

ui.search.addEventListener('input', renderPacks)
function refreshCategoryResults() {
  state.packLoad++
  state.related = null
  if (ui.category.value) state.kind = 'model'
  const packs = renderPacks()
  renderFiles()
  if (state.active && packs.some(pack => pack.id === state.active.id)) {
    if (state.file && eligibleFile(state.active, state.file)) return
    const file = state.active.files.find(file => eligibleFile(state.active, file))
    if (file) { void selectFile(file); return }
  }
  if (packs.length && packs[0].id !== state.active?.id) void selectPack(packs[0].id)
  else {
    state.active = null
    void selectFile(null)
    showViewerText(ui['pack-category'], '')
    showViewerText(ui['pack-title'], () => state.candidates ? tr('Кандидаты', 'Candidates') : tr('Библиотека ассетов', 'Asset library'))
    showViewerText(ui['pack-author'], '')
    showViewerText(ui.license, '')
    ui.license.title = ''
    ui['fab-link'].hidden = true
    status(() => state.candidates ? tr('В этой подборке пока нет кандидатов.', 'No candidates in this view yet.') : tr('В этой категории пока нет моделей.', 'No models in this category yet.'))
  }
}
ui.category.addEventListener('change', refreshCategoryResults)
ui['pack-list'].addEventListener('click', event => {
  const id = event.target.closest('[data-pack]')?.dataset.pack
  if (id) void selectPack(id)
})
ui['all-packs'].addEventListener('click', () => {
  state.candidates = false
  refreshCategoryResults()
})
ui['candidate-packs'].addEventListener('click', () => {
  state.candidates = true
  state.kind = ui.category.value ? 'model' : 'all'
  refreshCategoryResults()
})
ui['file-tabs'].addEventListener('click', event => {
  const kind = event.target.closest('[data-kind]')?.dataset.kind
  if (!kind) return
  state.related = null
  state.kind = kind
  state.limit = filePageSize
  renderFiles()
})
ui['model-textures'].addEventListener('click', () => {
  state.related = state.related ? null : new Set(state.file.relatedTextures)
  state.limit = filePageSize
  ui['file-list'].scrollTop = 0
  ui['file-search'].value = ''
  renderFiles()
})
ui['file-search'].addEventListener('input', () => { state.limit = filePageSize; renderFiles() })
ui['file-list'].addEventListener('click', event => {
  if (event.target.closest('[data-more]')) {
    state.limit += filePageSize
    renderFiles()
    return
  }
  const id = event.target.closest('[data-file]')?.dataset.file
  const file = state.active?.files.find(item => item.id === id)
  if (file && (file.id !== state.file?.id || state.previewFailed)) void selectFile(file)
})
ui.decision.addEventListener('click', event => {
  const status = event.target.closest('[data-status]')?.dataset.status
  if (status) void saveReview(currentMark()?.status === status ? '' : status)
})
ui['save-note'].addEventListener('click', () => void saveReview(currentMark()?.status ?? ''))
ui.fit.addEventListener('click', () => {
  if (ui['stage-image'].hidden) stage?.fit()
  else setImageZoom(1)
})
ui['zoom-in'].addEventListener('click', () => zoom(true))
ui['zoom-out'].addEventListener('click', () => zoom(false))
ui.lighting.addEventListener('change', () => stage?.setLighting(ui.lighting.value))
ui['preview-part'].addEventListener('change', () => {
  stage?.showPart(ui['preview-part'].value === '' ? -1 : Number(ui['preview-part'].value))
  renderTextureVariants()
  renderColorSource()
})
ui['texture-variant'].addEventListener('change', async () => {
  const load = state.load
  try {
    await stage?.setTextureVariant(Number(ui['texture-variant'].value))
    if (load === state.load) {
      renderColorSource()
      if (!ui['manual-texture'].hidden) renderManualImages()
    }
  } catch {
    if (load === state.load) {
      renderTextureVariants()
      showViewerText(ui.notice, () => tr('Текстура не открылась', 'Could not open the texture'))
    }
  }
})
ui.rotate.addEventListener('click', () => {
  if (!stage) return
  stage.controls.autoRotate = !stage.controls.autoRotate
  pressed(ui.rotate, stage.controls.autoRotate)
})
ui.wireframe.addEventListener('click', () => {
  const active = ui.wireframe.getAttribute('aria-pressed') !== 'true'
  stage?.wireframe(active)
  pressed(ui.wireframe, active)
})
ui.play.addEventListener('click', () => {
  if (ui.play.getAttribute('aria-pressed') === 'true') {
    stage?.pause()
    pressed(ui.play, false)
    showViewerText(ui.play, () => tr('Пуск', 'Play'))
  } else if (stage?.play(Number(ui.animation.value))) {
    pressed(ui.play, true)
    showViewerText(ui.play, () => tr('Пауза', 'Pause'))
  }
})
ui.animation.addEventListener('change', () => {
  if (ui.play.getAttribute('aria-pressed') === 'true') stage?.play(Number(ui.animation.value))
})
ui['animation-in-place'].addEventListener('change', () => stage?.setInPlace(ui['animation-in-place'].checked))

function updateSearchHint() {
  ui.search.placeholder = state.folder ? tr('Название папки или формат', 'Folder name or format') : tr('Название или автор', 'Title or author')
}

status(() => tr('Открываю локальный каталог…', 'Opening the local catalog…'))
mountViewerLanguage(locale => {
  document.documentElement.lang = locale
  updateSearchHint()
  const playing = ui.play.getAttribute('aria-pressed') === 'true'
  showViewerText(ui.play, () => playing ? tr('Пауза', 'Pause') : tr('Пуск', 'Play'))
  stage?.translate()
  audioPreview.translate()
  window.assetViewerDesktop?.setLanguage?.(locale)
})
document.documentElement.dataset.viewerReady = 'true'

try {
  const query = new URLSearchParams(location.search)
  const [index, review, config] = await Promise.all([json('/api/library').catch(() => ({ packs: [] })),
    json('/api/review').catch(() => ({ entries: {} })), json('/api/folder')])
  fab.packs = index.packs
  fab.marks = review.entries
  const selection = { pack: query.get('pack'), file: query.get('file') || undefined }
  const folderId = query.get('folder') ?? (query.get('pack') ? null : config.startup)
  let folder = null
  if (folderId) {
    const saved = savedFolders().find(entry => entry.id === folderId)
    await restoreFolders()
    folder = [...localFolders.values()].find(entry => entry.id === folderId || entry.root === saved?.root) ?? null
    if (!folder) {
      const info = await json('/api/folder/' + encodeURIComponent(folderId)).catch(() => null)
      if (info) folder = registerFolder(info)
    }
    if (folder) {
      if (selection.pack) selection.pack = localGroupId(folder, selection.pack)
      saveFolders()
    }
  }
  await activateCatalog(folder, selection)
  if (folderId && !folder) {
    showViewerText(ui['folder-status'], () => tr('Папка закрыта. Выберите её снова.', 'The folder is closed. Choose it again.'))
    if (!ui['folder-dialog'].open) ui['folder-dialog'].showModal()
  }
} catch (error) {
  topbar.show(null)
  status(() => errorText(error))
}
