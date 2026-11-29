import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

export async function until(check, name, timeout = 45_000) {
  const deadline = Date.now() + timeout
  for (;;) {
    const result = await check()
    if (result) return result
    if (Date.now() >= deadline) throw new Error('Timed out waiting for ' + name)
    await delay(160)
  }
}

function debugPage(socket) {
  const pending = new Map()
  let sequence = 0
  socket.addEventListener('message', event => {
    const response = JSON.parse(event.data)
    const entry = pending.get(response.id)
    if (!entry) return
    pending.delete(response.id)
    clearTimeout(entry.timer)
    if (response.error) entry.reject(new Error(response.error.message))
    else entry.resolve(response.result)
  })
  socket.addEventListener('close', () => {
    for (const { timer, reject } of pending.values()) {
      clearTimeout(timer)
      reject(new Error('Renderer connection closed.'))
    }
    pending.clear()
  })
  const call = (method, params) => new Promise((resolve, reject) => {
    const id = ++sequence
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error('Renderer command timed out: ' + method))
    }, 10_000)
    pending.set(id, { resolve, reject, timer })
    socket.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async expression => {
    const response = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text)
    return response.result.value
  }
  const request = async (route, body) => {
    assert.ok(route.startsWith('/api/'))
    const options = body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }
    const response = await evaluate(`(async () => {
      const response = await fetch(${JSON.stringify(route)}, ${JSON.stringify(options)});
      return { status: response.status, body: await response.json() };
    })()`)
    assert.ok(response.status < 400, route + ' returned ' + response.status + ': ' + JSON.stringify(response.body))
    return response.body
  }
  return { evaluate, request, call }
}

export function installedEnvironment(root, profile) {
  // The test runner uses Node. The installed application gets only Windows tools on PATH.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !/^(?:ASSET_VIEWER_|NODE_OPTIONS$|ELECTRON_RUN_AS_NODE$|FAB_ASSETS_ROOT$|PATH$)/i.test(name)))
  const windows = env.SystemRoot ?? 'C:\\Windows'
  Object.assign(env, { PATH: join(windows, 'System32') + ';' + windows, FAB_ASSETS_ROOT: join(root, 'fab'),
    ASSET_VIEWER_PORT: '0', ...(profile && { ASSET_VIEWER_DATA_DIR: profile }) })
  return env
}

async function profileDebugPort(profile) {
  if (!profile) return null
  const data = await readFile(join(profile, 'electron', 'DevToolsActivePort'), 'utf8').catch(() => '')
  const [port, socket] = data.trim().split(/\r?\n/)
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535 ||
      !/^\/devtools\/browser\/[a-f0-9-]+$/i.test(socket ?? '')) return null
  const response = await fetch('http://127.0.0.1:' + port + '/json/version', { signal: AbortSignal.timeout(2500) })
    .then(response => response.json()).catch(() => null)
  return response?.webSocketDebuggerUrl === 'ws://127.0.0.1:' + port + socket ? port : null
}

export async function withInstalledViewer(executable, root, profile, visit) {
  const child = spawn(executable, ['--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'], {
    cwd: root, windowsHide: true, env: installedEnvironment(root, profile), stdio: ['ignore', 'pipe', 'pipe'],
  })
  let logs = ''
  let launchError
  const exited = new Promise(resolve => {
    child.once('error', error => { launchError = error; resolve(null) })
    child.once('exit', resolve)
  })
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { logs = (logs + data).slice(-16_384) })
  let socket
  let page
  let failure
  try {
    const target = await until(async () => {
      if (launchError) throw launchError
      if (child.exitCode !== null) throw new Error('The installed application exited during startup (' + child.exitCode + ').')
      // The Portable launcher starts Electron in another process without forwarding its output.
      const port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(logs)?.[1] ?? await profileDebugPort(profile)
      if (!port) return null
      const targets = await fetch('http://127.0.0.1:' + port + '/json/list', { signal: AbortSignal.timeout(2500) })
        .then(response => response.json()).catch(() => [])
      return targets.find(item => item.type === 'page' && /^http:\/\/127\.0\.0\.1:\d+\//.test(item.url))
    }, 'installed desktop renderer')
    socket = new WebSocket(target.webSocketDebuggerUrl)
    await until(() => {
      if (socket.readyState === WebSocket.CLOSED) throw new Error('The renderer disconnected during startup.')
      return socket.readyState === WebSocket.OPEN
    }, 'renderer connection', 5000)
    page = debugPage(socket)
    await until(() => page.evaluate('document.documentElement?.dataset.viewerReady === "true"'), 'ready application window')
    assert.equal(await page.evaluate('document.title'), 'Asset Viewer')
    return await visit(page)
  } catch (error) {
    failure = new Error(error.message + '\n' + logs, { cause: error })
    throw failure
  } finally {
    if (page && socket.readyState === WebSocket.OPEN) await page.call('Browser.close').catch(() => {})
    socket?.close()
    const result = await Promise.race([exited, delay(7000, 'timeout', { ref: false })])
    if (result === 'timeout') {
      child.kill()
      await exited
      if (!failure) throw new Error('The test viewer did not close normally.')
    }
  }
}
