import { tr, viewerError, errorText, showViewerText } from '../viewer/language.js'
import { dropSelection, readFileDrop } from './selection.js'

export function mountDesktopDrop(bridge, handlers) {
  if (!bridge?.selectedFilePath) return
  for (const hint of document.querySelectorAll('[data-drop-hint]')) hint.hidden = false
  const rootFeedback = document.getElementById('desktop-drop-feedback')
  let highlighted
  let feedback
  let timer
  const isFileDrag = event => event.dataTransfer?.types.includes('Files')
  const dropTarget = event => event.target.closest?.('[data-drop-target]')

  function highlight(target) {
    if (target === highlighted) return
    highlighted?.classList.remove('desktop-drop-over')
    highlighted = target
    highlighted?.classList.add('desktop-drop-over')
  }

  function clearFeedback() {
    clearTimeout(timer)
    if (!feedback) return
    feedback.hidden = true
    showViewerText(feedback, '')
    feedback = null
  }

  document.addEventListener('dragover', event => {
    if (!isFileDrag(event)) return
    event.preventDefault()
    const target = dropTarget(event)
    event.dataTransfer.dropEffect = target ? 'copy' : 'none'
    highlight(target)
  })
  document.addEventListener('dragleave', event => {
    if (highlighted && !(event.relatedTarget instanceof Node && highlighted.contains(event.relatedTarget))) highlight(null)
  })
  document.addEventListener('dragend', () => highlight(null))
  document.addEventListener('drop', event => {
    if (!isFileDrag(event)) return
    event.preventDefault()
    highlight(null)
    clearFeedback()
    const zone = dropTarget(event)
    if (!zone) return
    try {
      const selection = readFileDrop(event.dataTransfer, bridge.selectedFilePath)
      const { target, paths } = dropSelection(zone.dataset.dropTarget, selection)
      if (!handlers[target](paths)) throw viewerError(() => tr('Дождитесь завершения текущей операции в этом разделе.', 'Wait for the current operation in this section to finish.'))
    } catch (error) {
      feedback = zone.closest('dialog')?.querySelector('[data-drop-feedback]') ?? rootFeedback
      showViewerText(feedback, () => errorText(error))
      feedback.hidden = false
      timer = setTimeout(clearFeedback, 7000)
    }
  })
}
