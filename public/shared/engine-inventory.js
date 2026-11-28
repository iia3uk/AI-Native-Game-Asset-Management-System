const labels = { defold: 'Defold Editor', unity: 'Unity Editor', unreal: 'Unreal Editor', blender: 'Blender' }

export function renderEngineInventory(list, inventory, { missing = 'Установка не обнаружена', unknown = 'Версия неизвестна' } = {}) {
  list.replaceChildren()
  for (const [engine, label] of Object.entries(labels)) {
    const candidates = inventory[engine] ?? []
    if (!candidates.length) {
      const row = document.createElement('li')
      row.textContent = label + ' · ' + missing
      list.append(row)
    }
    for (const { version, executable } of candidates) {
      const row = document.createElement('li')
      row.textContent = label + ' · ' + (version ?? unknown)
      const path = document.createElement('small')
      path.textContent = executable
      row.append(path)
      list.append(row)
    }
  }
}
