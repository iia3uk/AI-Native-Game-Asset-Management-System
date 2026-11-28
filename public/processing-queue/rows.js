function element(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

export const jobTitle = (job, text) => job.packageName ?? job.assetName ?? job.libraryName ?? text[job.type]
export const jobStatus = job => job.status === 'running' && job.cancelRequested ? 'cancelRequested' :
  job.status === 'running' && job.pauseRequested ? 'pauseRequested' : job.status === 'failed' ? 'failedJob' : job.status

export function jobRow(job, text, language) {
  const row = element('li', 'queue-row')
  row.dataset.id = job.id
  const header = element('div', 'queue-row-heading')
  const title = jobTitle(job, text)
  header.append(element('strong', '', title))
  header.append(element('span', 'queue-job-status', text[jobStatus(job)]))
  row.append(header)
  const details = [text[job.type]]
  if (job.libraryName && job.libraryName !== title) details.push(job.libraryName)
  if (job.type === 'scan' && job.progress) details.push(job.progress.toLocaleString(language) + ' ' + text.files)
  if (job.attempts) details.push(text.attempt + ' ' + job.attempts)
  details.push(new Date(job.createdAt).toLocaleString(language))
  row.append(element('small', 'queue-row-meta', details.join(' · ')))
  if (job.type !== 'scan' && job.status === 'running') {
    const progress = element('progress')
    progress.max = 100
    progress.value = job.progress
    progress.setAttribute('aria-label', text[job.type] + ' ' + title)
    row.append(progress)
  }
  if (job.error) row.append(element('p', 'queue-job-error', job.error))
  const actions = element('div', 'queue-row-actions')
  const add = action => {
    const button = element('button', 'control', text[action])
    button.type = 'button'
    button.dataset.action = action
    actions.append(button)
  }
  if (job.assetId) add('open')
  if (['pending', 'running', 'paused'].includes(job.status) && !job.cancelRequested) {
    if (job.status === 'paused') add('resume')
    else if (job.type === 'package-import' && !job.pauseRequested) add('pause')
    add('cancel')
  }
  if (['failed', 'interrupted', 'cancelled'].includes(job.status) && job.attempts < 3) add('retry')
  if (actions.childElementCount) row.append(actions)
  return row
}
