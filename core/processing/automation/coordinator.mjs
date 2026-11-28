export class AutomationCoordinator {
  #timer

  constructor(index, ignoredPaths, { interval = 300, runId = null } = {}) {
    this.wake = () => {
      if (!this.#timer) return
      try {
        index.automations.tick(ignoredPaths, Date.now(), runId)
      } catch (error) {
        console.error('Automation:', error.message)
      }
    }
    this.#timer = setInterval(this.wake, interval)
    this.#timer.unref()
    this.wake()
  }

  stop() {
    clearInterval(this.#timer)
    this.#timer = null
  }
}
