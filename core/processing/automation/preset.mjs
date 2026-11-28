import { IndexInputError } from '../../index/index-errors.mjs'
import { automationSettings, defaultAutomation } from './rule.mjs'

export function automationPreset(input) {
  if (input?.version !== 1 || Object.keys(input).some(key => !['version', 'settings'].includes(key)) ||
      !input.settings || Object.keys(input.settings).some(key => !Object.hasOwn(defaultAutomation, key))) {
    throw new IndexInputError('Выберите файл настроек сценария версии 1.')
  }
  return { version: 1, settings: automationSettings(input.settings) }
}
