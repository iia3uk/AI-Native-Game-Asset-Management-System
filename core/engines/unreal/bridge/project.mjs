import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const unrealBridgeVersion = 2
export const unrealBridgeRevision = 5
export const unrealBridgeScripts = ['entry.py', 'registry.py', 'exporters.py', 'materials.py']
const scripts = fileURLToPath(new URL('./editor/', import.meta.url))

// Only enable the engine's own known Interchange plugins, when installed.
export async function interchangePlugins(executable) {
  if (!executable) return []
  const engine = dirname(dirname(dirname(executable)))
  const available = async path => stat(path).then(info => info.isFile()).catch(() => false)
  if (!await available(join(engine, 'Plugins', 'Interchange', 'Runtime', 'Interchange.uplugin'))) return []
  const plugins = [{ Name: 'Interchange', Enabled: true }]
  if (await available(join(engine, 'Plugins', 'Interchange', 'Editor', 'InterchangeEditor.uplugin'))) {
    plugins.push({ Name: 'InterchangeEditor', Enabled: true })
  }
  return plugins
}

export async function createUnrealProject(root, targets, signal, { executable } = {}) {
  const project = join(root, 'AssetViewerBridge.uproject')
  const code = join(root, 'Bridge')
  const config = join(root, 'Config')
  await Promise.all([code, config, join(root, 'Content'), join(root, 'BridgeOutput')].map(path => mkdir(path, { recursive: true })))
  const options = { signal, flag: 'wx' }
  const plugins = await interchangePlugins(executable)
  await Promise.all([
    writeFile(project, JSON.stringify({ FileVersion: 3, DisableEnginePluginsByDefault: true,
      Plugins: [{ Name: 'PythonScriptPlugin', Enabled: true }, ...plugins] }), options),
    writeFile(join(config, 'DefaultEngine.ini'), '[/Script/PythonScriptPlugin.PythonScriptPluginSettings]\nbIsolateInterpreterEnvironment=True\n', options),
    writeFile(join(root, 'bridge-request.json'), JSON.stringify({ version: unrealBridgeVersion, targets }), options),
    ...unrealBridgeScripts.map(async file => writeFile(join(code, file), await readFile(join(scripts, file), { signal }), options)),
  ])
  return { project, script: join(code, 'entry.py') }
}
