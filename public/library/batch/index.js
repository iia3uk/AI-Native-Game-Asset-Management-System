import { mountBatchCollections } from './collections.js'
import { mountBatchMetadata } from './metadata.js'

import { indexLabels } from '../labels.js'

const limit = 100

export function mountAssetBatch(panel, toolbar, options) {
  const pageButton = toolbar.querySelector('[data-page]')
  const clear = toolbar.querySelector('[data-clear]')
  const count = toolbar.querySelector('[data-count]')
  const chosen = panel.querySelector('.batch-chosen')
  const selected = new Map()
  let text = indexLabels.ru
  const metadata = mountBatchMetadata(panel.querySelector('[data-metadata]'),
    { ...options, labels: () => text, selectedIds: () => [...selected.keys()] })
  const collections = mountBatchCollections(panel.querySelector('[data-collections]'),
    { ...options, labels: () => text, selected: () => [...selected.values()] })
  let page = []
  let busy = false

  function renderChosen() {
    chosen.replaceChildren(...Array.from(selected.values(), item => {
      const row = document.createElement('li')
      const label = document.createElement('span')
      const path = document.createElement('small')
      const remove = document.createElement('button')
      label.textContent = item.name
      path.textContent = item.library + ' / ' + item.path
      label.append(path)
      remove.type = 'button'
      remove.className = 'control'
      remove.addEventListener('click', () => {
        const index = Array.from(chosen.children).indexOf(row)
        selected.delete(item.id)
        selectionChanged()
        const next = chosen.children[Math.min(index, chosen.children.length - 1)]
        const target = next?.querySelector('button') || pageButton
        target.focus()
      })
      row.append(label, remove)
      return row
    }))
  }

  function paintChosen() {
    const items = [...selected.values()]
    for (const [index, button] of [...chosen.querySelectorAll('button')].entries()) {
      const item = items[index]
      button.textContent = text.deselect
      button.setAttribute('aria-label', text.deselectAsset(item.library + ' / ' + item.path))
      button.disabled = busy
    }
  }

  function pageSelection() {
    const available = page.filter(({ item }) => !item.missingSince)
    const remaining = available.filter(({ item }) => !selected.has(item.id))
    return { available, remaining, all: available.length > 0 && remaining.length === 0 }
  }

  function update() {
    const { available, remaining, all } = pageSelection()
    const outside = selected.size - page.filter(({ item }) => selected.has(item.id)).length
    pageButton.textContent = all ? text.deselectPage : text.selectPage
    pageButton.disabled = busy || !available.length || selected.size + remaining.length > limit
    clear.disabled = busy
    clear.hidden = !selected.size
    const label = text.selectedCount(selected.size, limit, outside)
    if (count.textContent !== label) count.textContent = label
    for (const { item, checkbox } of page) {
      checkbox.setAttribute('aria-label', text.selectAsset(item.library + ' / ' + item.path))
      checkbox.checked = selected.has(item.id)
      checkbox.disabled = busy || (Boolean(item.missingSince) || selected.size >= limit) && !checkbox.checked
    }
    paintChosen()
    panel.hidden = !selected.size
    metadata.update(busy)
    collections.update(busy)
  }

  function selectionChanged() {
    if (!selected.size) {
      panel.open = false
      metadata.reset()
      collections.reset()
    }
    renderChosen()
    update()
  }

  pageButton.addEventListener('click', () => {
    const { available, remaining, all } = pageSelection()
    if (all) {
      for (const { item } of available) selected.delete(item.id)
    } else {
      for (const { item } of remaining) selected.set(item.id, item)
    }
    selectionChanged()
  })
  clear.addEventListener('click', () => {
    selected.clear()
    selectionChanged()
    pageButton.focus()
  })

  return {
    render(items, renderRow) {
      page = items.map(item => {
        const label = document.createElement('label')
        const checkbox = document.createElement('input')
        label.className = 'batch-picker'
        checkbox.type = 'checkbox'
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) selected.set(item.id, item)
          else selected.delete(item.id)
          selectionChanged()
        })
        label.append(checkbox)
        renderRow(item, label)
        if (selected.has(item.id)) selected.set(item.id, item)
        return { item, checkbox }
      })
      renderChosen()
      update()
    },
    translate(labels) {
      text = labels
      update()
      metadata.translate()
      collections.translate()
    },
    busy(value) {
      busy = value
      update()
    },
    disconnect(libraryId) {
      for (const [id, item] of selected) {
        if (item.libraryId === libraryId) selected.delete(id)
      }
      selectionChanged()
    },
    reset() {
      selected.clear()
      selectionChanged()
    },
  }
}
