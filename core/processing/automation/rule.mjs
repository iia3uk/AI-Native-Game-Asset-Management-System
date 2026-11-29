import { IndexInputError } from '../../index/index-errors.mjs'
import { automationPackageFormats } from '../../packages/watch-formats.mjs'
import { stringField } from '../../index/asset-metadata.mjs'
import { automationError } from './errors.mjs'

const defaultAssetFilter = Object.freeze({ category: '', tag: '', review: 'any' })

export const defaultAutomation = Object.freeze({
  trigger: 'change', intervalMinutes: 30, formats: [], packageFolder: '', maxPackageMiB: null,
  imports: true, exportFormats: 'fbx,glb', previews: true, kind: 'all', duplicates: true, assetFilter: defaultAssetFilter,
})

export const storedAutomation = json => ({ ...defaultAutomation, ...JSON.parse(json) })

function relativeFolder(value) {
  if (typeof value !== 'string' || value.length > 512 || /[\x00-\x1f\x7f:*?"<>|]/.test(value)) {
    throw automationError('relative-subfolder', 'Укажите подпапку относительно библиотеки.')
  }
  const folder = value.trim().replaceAll('\\', '/').replace(/\/+$/, '')
  if (value.trim().startsWith('/') || value.trim().startsWith('\\') ||
      (folder && folder.split('/').some(part => !part.trim() || part === '.' || part === '..'))) {
    throw automationError('relative-subfolder', 'Укажите подпапку относительно библиотеки.')
  }
  return folder
}

function validateAssetFilter(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !Object.hasOwn(defaultAssetFilter, key))) {
    throw automationError('invalid-asset-filter', 'Некорректные условия для ассетов.')
  }
  const { category, tag, review } = { ...defaultAssetFilter, ...input }
  if (!['any', 'unreviewed', 'candidate', 'later', 'excluded'].includes(review)) {
    throw automationError('invalid-review', 'Некорректная отметка отбора.')
  }
  try {
    return { category: stringField(category, 80), tag: stringField(tag, 60), review }
  } catch (error) {
    if (!(error instanceof IndexInputError)) throw error
    throw automationError('invalid-filter-text', error.message)
  }
}

export function automationSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw automationError('settings-required', 'Укажите настройки сценария.')
  }
  const { trigger, intervalMinutes, formats, packageFolder, maxPackageMiB, imports, exportFormats, previews, kind, duplicates, assetFilter } =
    { ...defaultAutomation, ...input }
  if (!['change', 'interval'].includes(trigger) || !Number.isSafeInteger(intervalMinutes) ||
      intervalMinutes < 1 || intervalMinutes > 10080 || !Array.isArray(formats) || formats.length > automationPackageFormats.length ||
      formats.some(format => !automationPackageFormats.includes(format)) || typeof previews !== 'boolean' ||
      !['all', 'model', 'image'].includes(kind) || typeof duplicates !== 'boolean' || typeof imports !== 'boolean' ||
      !['glb', 'fbx,glb'].includes(exportFormats) ||
      (maxPackageMiB !== null && (!Number.isSafeInteger(maxPackageMiB) || maxPackageMiB < 1 || maxPackageMiB > 32768))) {
    throw automationError('invalid-settings', 'Некорректные настройки сценария.')
  }
  return { trigger, intervalMinutes, formats: [...new Set(formats)].sort(), packageFolder: relativeFolder(packageFolder),
    maxPackageMiB, imports, exportFormats, previews, kind, duplicates, assetFilter: validateAssetFilter(assetFilter) }
}

export const nextAutomationAt = (settings, time) => settings.trigger === 'interval' ? time + settings.intervalMinutes * 60_000 : null
