import { renderEngineInventory } from '../shared/engine-inventory.js'

export function mountEngineStatus({ json }) {
  const discover = document.getElementById('package-engines')
  const list = document.getElementById('package-engine-list')
  const status = document.getElementById('package-engine-status')
  discover.addEventListener('click', async () => {
    discover.disabled = true
    status.textContent = 'Поиск инструментов…'
    try {
      const inventory = await json('/api/index/engines')
      renderEngineInventory(list, inventory)
      status.textContent = ''
    } catch (error) {
      status.textContent = error.message
    } finally {
      discover.disabled = false
    }
  })
}
