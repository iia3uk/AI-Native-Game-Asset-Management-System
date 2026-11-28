import { IndexInputError } from '../../index/index-errors.mjs'
import { watchedPackageFormats } from '../../packages/watch-formats.mjs'

export const defaultAutomation = Object.freeze({
  trigger: 'change', intervalMinutes: 30, formats: [], previews: true, kind: 'all', duplicates: true,
})

export function automationSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new IndexInputError('Укажите настройки сценария.')
  }
  const { trigger, intervalMinutes, formats, previews, kind, duplicates } = { ...defaultAutomation, ...input }
  if (!['change', 'interval'].includes(trigger) || !Number.isSafeInteger(intervalMinutes) ||
      intervalMinutes < 1 || intervalMinutes > 10080 || !Array.isArray(formats) || formats.length > watchedPackageFormats.length ||
      formats.some(format => !watchedPackageFormats.includes(format)) || typeof previews !== 'boolean' ||
      !['all', 'model', 'image'].includes(kind) || typeof duplicates !== 'boolean') {
    throw new IndexInputError('Некорректные настройки сценария.')
  }
  return { trigger, intervalMinutes, formats: [...new Set(formats)].sort(), previews, kind, duplicates }
}

export const nextAutomationAt = (settings, time) => settings.trigger === 'interval' ? time + settings.intervalMinutes * 60_000 : null
