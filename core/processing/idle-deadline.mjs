export function idleDeadline(timeoutMs) {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(new DOMException('Operation stopped making progress.', 'TimeoutError')), timeoutMs)
  timer.unref()
  return {
    signal: abort.signal,
    activity() {
      if (!abort.signal.aborted) timer.refresh()
    },
    dispose() { clearTimeout(timer) },
  }
}
