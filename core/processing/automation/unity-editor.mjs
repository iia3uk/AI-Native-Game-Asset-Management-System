import { unityBridgeVersionPattern } from '../../engines/unity/options.mjs'
import { automationError } from './errors.mjs'

export function workflowUnityEditorVersion(value) {
  if (value === '') return ''
  if (typeof value !== 'string' || !unityBridgeVersionPattern.test(value)) {
    throw automationError('unity-editor-version', 'Укажите точную версию Unity 6 для импорта .unitypackage.')
  }
  return value
}
