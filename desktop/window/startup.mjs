import { desktopFailure } from './dialog-language.mjs'
import { once } from 'node:events'
import { setTimeout } from 'node:timers/promises'

async function waitForInterface(webContents, url, signal) {
  await webContents.loadURL(url)
  while (!signal.aborted) {
    if (await webContents.executeJavaScript('document.documentElement.dataset.viewerReady === "true"')) return
    await setTimeout(100, undefined, { signal })
  }
}

export function rendererFailure({ reason, exitCode }) {
  return desktopFailure('Процесс интерфейса завершился (' + reason + ', код ' + exitCode + ').',
    'The interface process exited (' + reason + ', code ' + exitCode + ').')
}

export async function loadViewerWindow(window, url, { showWindow, timeoutMs = 15_000 }) {
  const { webContents } = window
  const timeout = new AbortController()
  const options = { signal: timeout.signal }
  const painted = showWindow ? once(window, 'ready-to-show', options) : Promise.resolve()
  try {
    await Promise.race([
      once(webContents, 'render-process-gone', options).then(([, details]) => { throw rendererFailure(details) }),
      once(webContents, 'preload-error', options).then(([, , error]) => {
        throw desktopFailure('Не удалось запустить интерфейс Asset Viewer (' + error.message + ').',
          'Could not start the Asset Viewer interface (' + error.message + ').', { cause: error })
      }),
      setTimeout(timeoutMs, undefined, options).then(() => {
        const seconds = timeoutMs / 1000
        throw desktopFailure('Интерфейс Asset Viewer не загрузился за ' + seconds + ' с.',
          'The Asset Viewer interface did not load within ' + seconds + ' seconds.')
      }),
      Promise.all([waitForInterface(webContents, url, timeout.signal), painted]),
    ])
    if (showWindow) window.show()
  } finally {
    timeout.abort()
  }
}
