import { automationError } from './errors.mjs'
import { automationSettings, defaultAutomation } from './rule.mjs'

export function automationPreset(input) {
  if (input?.version !== 1 || Object.keys(input).some(key => !['version', 'settings'].includes(key)) ||
      !input.settings || Object.keys(input.settings).some(key => !Object.hasOwn(defaultAutomation, key))) {
    throw automationError('invalid-preset', 'Выберите файл настроек сценария версии 1.')
  }
  return { version: 1, settings: automationSettings(input.settings) }
}
