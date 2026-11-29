import { dirname } from 'node:path'
import { blenderPreview } from '../engines/blender/preview.mjs'
import { servePainterProject } from '../engines/substance-painter/preview.mjs'
import { serveUnrealPreview } from '../engines/unreal/viewer/file-preview.mjs'
import { blenderModels } from '../files/formats.mjs'
import { fabNativeFile, fabUnrealSource } from '../library/fab/native-files.mjs'

const routePattern = /^\/api\/packs\/([a-f\d-]{36})\/(blend|painter|painter-preview|unreal-source|unreal-preview)\/([a-f\d]+)$/i
const outputPattern = /^\/fab-previews\/([a-f\d-]{36})\/([a-f\d]+)$/i

export function fabNativeRoutes({ library, fabJson, isAsset, json, allowsWrite, safeFile, sendFile }) {
  const packs = new Map()

  async function action(request, response, path) {
    const match = routePattern.exec(path)
    if (!match) return false
    if (!allowsWrite(request)) {
      json(response, 403, { error: 'Недопустимый источник запроса' })
      return true
    }
    const [, packId, operation, fileId] = match
    const document = await fabJson('Viewer/packs/' + packId + '.json')
    const entry = library && await fabNativeFile(library, packId, fileId, document)
    if (!entry || !await isAsset(entry.catalogPath)) {
      json(response, 404, { error: 'Файл отсутствует.' })
      return true
    }
    const { root, file } = entry
    if (operation === 'blend' && blenderModels.has(file.ext)) {
      const pack = packs.get(packId) ?? { id: packId, previews: new Map() }
      packs.set(packId, pack)
      try {
        await blenderPreview({ ...pack, root }, file)
        json(response, 200, { preview: '/fab-previews/' + packId + '/' + fileId })
      } catch (error) {
        json(response, 422, { error: error.message })
      }
    } else if ((operation === 'painter' || operation === 'painter-preview') && file.ext === 'spp') {
      await servePainterProject(root, file, response, json, operation === 'painter-preview')
    } else if (operation === 'unreal-preview' && file.ext === 'uasset') {
      await serveUnrealPreview(root, file, response, json)
    } else if (operation === 'unreal-source') {
      const source = entry.packRoot && await fabUnrealSource(entry)
      json(response, source ? 200 : 422, source ? { source } : { error: 'Папка этого набора Unreal недоступна.' })
    } else {
      json(response, 404, { error: 'Формат не поддерживается для этой операции.' })
    }
    return true
  }

  async function output(request, response, path) {
    const match = outputPattern.exec(path)
    if (!match) return false
    const [, packId, fileId] = match
    const preview = await packs.get(packId)?.previews.get(fileId)?.catch(() => null)
    await sendFile(request, response, preview && await safeFile(dirname(preview), preview), true)
    return true
  }

  return { action, output }
}
