import { renameSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'

const retryDelays = [10, 25, 50, 100, 200, 400]
const sharingErrors = new Set(['EPERM', 'EACCES', 'EBUSY'])

export async function publishThumbnail(temporary, destination, { publish, beforeRetry, signal }) {
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted()
    let renameError
    try {
      publish(() => {
        try {
          renameSync(temporary, destination)
        } catch (error) {
          renameError = error
          throw error
        }
      })
      return
    } catch (error) {
      if (process.platform !== 'win32' || error !== renameError ||
          !sharingErrors.has(error.code) || attempt === retryDelays.length) throw error
    }
    // Release the job transaction while existing cache readers close their handles.
    await delay(retryDelays[attempt], undefined, { signal })
    await beforeRetry?.()
  }
}
