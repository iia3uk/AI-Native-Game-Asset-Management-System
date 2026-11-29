import { mountSavedVisualReport, supportsVisualReport } from '../shared/saved-visual-report.js'

function revealReview(panel) {
  const results = panel.closest('.assistant-groups')
  const viewport = results.getBoundingClientRect()
  const { top, bottom, height } = panel.getBoundingClientRect()
  results.scrollTop += top < viewport.top || height > results.clientHeight ?
    top - viewport.top : Math.max(0, bottom - viewport.bottom)
}

export function mountVisualReviews(template, json) {
  const expanded = new Set()
  let activePlan
  let view

  function close() { view?.abort() }

  function begin(plan, locale, labels) {
    close()
    if (plan !== activePlan) expanded.clear()
    activePlan = plan
    const { signal } = view = new AbortController()

    return (asset, groupIndex) => {
      if (!supportsVisualReport(asset.ext)) return null
      const key = groupIndex + ':' + asset.id
      const panel = template.content.firstElementChild.cloneNode(true)
      const heading = panel.querySelector('summary')
      const status = panel.querySelector('[role=status]')
      const render = mountSavedVisualReport(panel.querySelector('[data-visual-report]'))
      heading.textContent = labels.visualReport
      heading.setAttribute('aria-label', labels.visualReport + ' ' + asset.name)
      let operation

      panel.addEventListener('toggle', async () => {
        if (signal.aborted || !panel.closest('dialog')?.open) return
        operation?.abort()
        if (!panel.open) {
          expanded.delete(key)
          return
        }
        const request = operation = new AbortController()
        const pending = AbortSignal.any([signal, request.signal])
        expanded.add(key)
        render(null, { language: locale, locale })
        status.textContent = labels.visualLoading
        const params = new URLSearchParams({ asset: asset.id, language: asset.visualEvidence?.language ?? locale })
        if (plan.project) {
          params.set('project', plan.project.id)
          params.set('revision', plan.project.revision)
        }
        try {
          const result = await json('/api/index/assistant/visual-report?' + params, { signal: pending })
          if (pending.aborted || !panel.open) return
          render(result.report, { language: result.language, locale })
          status.textContent = result.report ? (result.language !== locale ? labels.visualAlternate : '') :
            labels.visualStates[result.status] ?? labels.visualUnavailable
        } catch (error) {
          if (pending.aborted) return
          status.textContent = ['project-changed', 'project-not-found'].includes(error.code) ? labels.visualProjectChanged :
            error.code === 'assistant-report-unavailable' ? labels.visualUnavailable : labels.visualError
        }
        if (!pending.aborted && document.activeElement === heading) revealReview(panel)
      })
      panel.open = expanded.has(key)
      return panel
    }
  }

  return { begin, close }
}
