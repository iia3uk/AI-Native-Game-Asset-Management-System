export function mountBatchMetadata(form, { json, post, run, selectedIds, refresh, labels, errorText }) {
  const { applyCategory, category, review, tagAction, tags } = form.elements
  const submit = form.querySelector('button')
  const result = form.querySelector('[data-result]')
  let busy = false
  let message = () => ''

  function show(render) {
    message = render
    result.textContent = message()
  }

  function change() {
    const updates = {}
    if (applyCategory.checked) updates.category = category.value
    if (review.value !== 'unchanged') updates.review = review.value
    const terms = tags.value.split(',').map(tag => tag.trim()).filter(Boolean)
    if (terms.length) updates[tagAction.value] = terms
    return updates
  }

  function update(locked = busy) {
    busy = locked
    form.querySelector('fieldset').disabled = busy
    category.disabled = !applyCategory.checked
    submit.disabled = !selectedIds().length || !Object.keys(change()).length
  }

  form.addEventListener('input', () => update())
  form.addEventListener('submit', event => {
    event.preventDefault()
    const assetIds = selectedIds()
    const updates = change()
    if (busy || !assetIds.length || !Object.keys(updates).length) return
    void run(async () => {
      try {
        const { changed } = await json('/api/index/assets/batch', post({ assetIds, change: updates }))
        show(() => labels().batchUpdated(changed))
        try {
          await refresh(assetIds)
        } catch (error) {
          show(() => labels().batchUpdated(changed) + '. ' + labels().batchRefresh + ' ' + errorText(error))
        }
      } catch (error) {
        show(() => errorText(error))
      }
    })
  })

  return {
    update,
    translate() { result.textContent = message() },
    reset() {
      form.reset()
      show(() => '')
      update()
    },
  }
}
