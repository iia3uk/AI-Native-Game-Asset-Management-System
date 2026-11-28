import { setTimeout as delay } from 'node:timers/promises'
import { ProcessingWorker } from '../../core/processing/processing-worker.mjs'
import { AutomationCoordinator } from '../../core/processing/automation/coordinator.mjs'
import { ThumbnailCache } from '../../core/thumbnails/thumbnail-cache.mjs'
import { cliExportRoots } from './package-export.mjs'

export async function waitForAutomation(index, paths, run) {
  if (run.finishedAt) return run
  const cache = new ThumbnailCache(paths.thumbnails)
  const automationRunId = run.id
  const protectedRoots = await cliExportRoots(paths)
  const workers = [
    new ProcessingWorker(index, { automationRunId }),
    new ProcessingWorker(index, { type: 'package-import', importDirectory: paths.imports, automationRunId }),
    new ProcessingWorker(index, { type: 'thumbnail', cache, automationRunId }),
  ]
  const coordinator = new AutomationCoordinator(index, [paths.cache, paths.backups, paths.imports], {
    runId: run.id, importDirectory: paths.imports, protectedRoots,
  })
  const controller = new AbortController()
  const abort = () => controller.abort()
  const events = ['SIGINT', 'SIGTERM']
  for (const event of events) process.once(event, abort)
  try {
    let current = index.automations.get(run.id)
    while (!current.finishedAt) {
      await delay(250, undefined, { signal: controller.signal })
      current = index.automations.get(run.id)
    }
    return current
  } finally {
    await coordinator.stop()
    await Promise.all(workers.map(worker => worker.stop()))
    for (const event of events) process.off(event, abort)
  }
}
