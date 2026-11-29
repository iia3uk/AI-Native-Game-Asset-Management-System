import { tr, showImporterText } from './language.js'
import { observeWorkspaceLanguage } from '../shared/workspace-language.js'
import { renderEngineInventory } from '../shared/engine-inventory.js'

export function mountEngineStatus({ json }) {
  const discover = document.getElementById('package-engines')
  const list = document.getElementById('package-engine-list')
  const status = document.getElementById('package-engine-status')
  let inventory
  const render = () => {
    if (inventory) renderEngineInventory(list, inventory, {
      missing: tr('Установка не обнаружена', 'Installation not found'),
      unknown: tr('Версия неизвестна', 'Unknown version'),
    })
  }
  observeWorkspaceLanguage(render)
  discover.addEventListener('click', async () => {
    discover.disabled = true
    showImporterText(status, () => tr('Поиск инструментов…', 'Finding installed tools…'))
    try {
      inventory = await json('/api/index/engines')
      render()
      showImporterText(status, '')
    } catch (error) {
      showImporterText(status, error.message)
    } finally {
      discover.disabled = false
    }
  })
}
