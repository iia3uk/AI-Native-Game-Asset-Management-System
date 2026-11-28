import { randomUUID } from 'node:crypto'
import { basename, dirname } from 'node:path'
import { IndexConflictError, IndexInputError } from '../../index/index-errors.mjs'
import { removeDirectory } from '../../packages/export/directories.mjs'
import { verifyDefoldDestination } from './defold-destination.mjs'
import { prepareDefoldExports } from './defold.mjs'

export class AutomationDefoldWorker {
  #owner = randomUUID()
  #stop = new AbortController()
  #task

  constructor(index, { importDirectory, protectedRoots, runId }) {
    Object.assign(this, { index, importDirectory, protectedRoots, runId })
  }

  wake() {
    if (this.#task || this.#stop.signal.aborted) return
    const action = this.index.automations.defold.claim(this.#owner, Date.now(), this.runId)
    if (action) this.#task = this.#export(action).catch(error => console.error('Automation Defold:', error.message))
      .finally(() => { this.#task = undefined })
  }

  async stop() {
    this.#stop.abort()
    await this.#task
  }

  async #export({ runId, destination, stages }) {
    const state = this.index.automations.defold
    const owner = this.#owner
    const cancelled = new AbortController()
    const signal = AbortSignal.any([this.#stop.signal, cancelled.signal])
    const renew = () => {
      try {
        if (!state.renew(runId, owner, Date.now())) cancelled.abort()
      } catch (error) { cancelled.abort(error) }
    }
    const timer = setInterval(renew, 1000)
    timer.unref()
    const trackStages = next => {
      if (!state.track(runId, owner, Date.now(), next)) cancelled.abort()
      signal.throwIfAborted()
    }
    try {
      await verifyDefoldDestination(destination)
      for (const stale of stages.slice(0, 2)) {
        renew()
        signal.throwIfAborted()
        if (typeof stale?.path === 'string' && dirname(stale.path) === destination.path &&
            /^\.asset-viewer-(project|defold)-[a-z0-9]{6}$/i.test(basename(stale.path))) {
          await removeDirectory(destination, stale)
        }
      }
      trackStages([])
      const result = await prepareDefoldExports(this.index, runId, { importDirectory: this.importDirectory,
        protectedRoots: this.protectedRoots, destination: destination.path, target: destination, signal, renew, trackStages })
      signal.throwIfAborted()
      state.finish(runId, owner, Date.now(), result)
    } catch (error) {
      if (signal.aborted) return
      const known = error instanceof IndexInputError || error instanceof IndexConflictError
      if (!known) console.error('Automation Defold:', error.message)
      state.finish(runId, owner, Date.now(), {
        runId, projects: [], issues: [{ error: known ? error.message : 'Не удалось выполнить экспорт Defold.' }],
      })
    } finally {
      clearInterval(timer)
      state.release(runId, owner)
    }
  }
}
