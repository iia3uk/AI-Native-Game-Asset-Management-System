import { IndexInputError } from '../index/index-errors.mjs'
import { detectPackage } from '../packages/detect.mjs'
import { inspectPackage, packageOptions } from '../packages/dispatch.mjs'
import { folderPackageSource, scanPackageFolder } from '../packages/folder.mjs'
import { importSource, packageHashPattern } from '../packages/source.mjs'

export function packageRoutes({ json, body, shutdown, wake, ignoredPaths }) {
  let inspecting = false
  return async (index, request, response, action) => {
    const input = await body(request).catch(() => null)
    const source = () => input?.root === undefined ? importSource(input?.path) :
      folderPackageSource(input.root, input.path, ignoredPaths)
    if (action === 'inspect' || action === 'folder') {
      if (inspecting) return json(response, 409, {
        error: 'Уже выполняется анализ пакета или папки.', code: 'package-inspect-busy',
      })
      inspecting = true
      const client = new AbortController()
      const abort = () => client.abort()
      response.once('close', abort)
      const timeout = action === 'inspect' ? AbortSignal.timeout(120_000) : null
      try {
        const signals = [shutdown, client.signal]
        if (timeout) signals.push(timeout)
        const signal = AbortSignal.any(signals)
        const result = action === 'folder'
          ? await scanPackageFolder(input?.path, { ignoredPaths, signal, structured: input?.structured === true }) :
          { package: await inspectPackage(await source(), { signal }) }
        return json(response, 200, result)
      } catch (error) {
        if (response.destroyed) return
        if (timeout?.aborted || (action === 'folder' && error.name === 'TimeoutError')) return json(response, 408, {
          error: 'Истекло время анализа пакета или папки.', code: 'package-inspect-timeout',
        })
        throw error
      } finally {
        response.off('close', abort)
        inspecting = false
      }
    }
    if (typeof input?.hash !== 'string' || !packageHashPattern.test(input.hash)) {
      throw new IndexInputError('Сначала проанализируйте пакет.', { code: 'package-inspect-required' })
    }
    const file = await source()
    const { formats, ...options } = packageOptions(await detectPackage(file), input)
    const job = index.jobs.enqueueImport(file.path, input.hash, formats, options)
    wake()
    return json(response, 202, { job })
  }
}
