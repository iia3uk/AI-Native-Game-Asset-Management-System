import { renderEngineInventory } from '../shared/engine-inventory.js'
import { bindWorkspaceLanguage } from '../shared/workspace-language.js'
import { mountDefoldBuilders } from './defold-builders.js'
import { mountDiagnostics } from './diagnostics.js'
import { mountProviderSettings } from './providers.js'
import { mountUnrealEditor } from './unreal-editor.js'
import { mountUpdates } from './updates.js'
import { strings } from './strings.js'

export function mountSystemSettings({ json, post }) {
  const $ = name => document.getElementById('system-' + name)
  const dialog = $('dialog')
  const locale = $('language')
  const language = () => locale.value
  const text = () => strings[language()]
  const providers = mountProviderSettings($('providers'), { json, post, text })
  const diagnostics = mountDiagnostics($('diagnostics'), { json, post, text, language })
  const defoldBuilders = mountDefoldBuilders($('defold-builders'), text)
  const unrealEditor = mountUnrealEditor($('unreal-editor'), text, () => void loadEngines())
  const updates = mountUpdates($('updates'), text)
  const buttons = [...dialog.querySelectorAll('[data-pane]')]
  dialog.querySelector('[data-pane="updates"]').hidden = !window.assetViewerDesktop?.updates
  const reloadEngines = $('refresh-engines')
  const defoldExtension = $('defold-extension')
  const extensionStatus = $('defold-extension-status')
  const revealDefoldExtension = window.assetViewerDesktop?.revealDefoldExtension
  defoldExtension.hidden = !revealDefoldExtension
  let inventory
  let pane = 'providers'

  function renderEngines() {
    if (inventory) renderEngineInventory($('engine-list'), inventory, { missing: text().missingEngine, unknown: text().unknownEngine })
  }
  async function loadEngines() {
    if (reloadEngines.disabled) return
    reloadEngines.disabled = true
    void defoldBuilders.load()
    void unrealEditor.load()
    $('engine-status').textContent = text().loading
    try {
      inventory = await json('/api/index/engines')
      $('engine-status').textContent = ''
      renderEngines()
    } catch (error) {
      $('engine-status').textContent = error.message
    } finally {
      reloadEngines.disabled = false
    }
  }
  const views = { providers, diagnostics, updates, engines: { load: loadEngines, translate: renderEngines } }

  function translate() {
    dialog.lang = language()
    for (const node of dialog.querySelectorAll('[data-label]')) node.textContent = text()[node.dataset.label]
    for (const { translate } of Object.values(views)) translate()
    defoldBuilders.translate()
    unrealEditor.translate()
    extensionStatus.textContent = text().defoldExtensionMissing
  }

  function show(name) {
    pane = name
    for (const button of buttons) {
      const active = button.dataset.pane === pane
      button.setAttribute('aria-pressed', String(active))
      $(button.dataset.pane).hidden = !active
    }
    if (pane !== 'providers') views[pane].load()
  }

  $('mode').addEventListener('click', () => {
    dialog.showModal()
    show(pane)
    if (pane === 'providers') void providers.load()
  })
  $('close').addEventListener('click', () => dialog.close())
  for (const button of buttons) button.addEventListener('click', () => show(button.dataset.pane))
  reloadEngines.addEventListener('click', () => void loadEngines())
  defoldExtension.addEventListener('click', async () => {
    defoldExtension.disabled = true
    try {
      extensionStatus.hidden = await revealDefoldExtension()
    } catch {
      extensionStatus.hidden = false
    } finally {
      defoldExtension.disabled = false
    }
  })
  bindWorkspaceLanguage(locale, translate)
}
