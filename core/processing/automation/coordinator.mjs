import { AutomationDefoldWorker } from './defold-worker.mjs'

export class AutomationCoordinator {
  #timer
  #defold

  constructor(index, ignoredPaths, { interval = 300, runId = null, importDirectory, protectedRoots = [] } = {}) {
    if (importDirectory) this.#defold = new AutomationDefoldWorker(index, {
      runId, importDirectory, protectedRoots: [...protectedRoots, ...ignoredPaths],
    })
    this.wake = () => {
      if (!this.#timer) return
      try {
        index.automations.tick(ignoredPaths, Date.now(), runId)
        this.#defold?.wake()
      } catch (error) {
        console.error('Automation:', error.message)
      }
    }
    this.#timer = setInterval(this.wake, interval)
    this.#timer.unref()
    this.wake()
  }

  async stop() {
    clearInterval(this.#timer)
    this.#timer = null
    await this.#defold?.stop()
  }
}
