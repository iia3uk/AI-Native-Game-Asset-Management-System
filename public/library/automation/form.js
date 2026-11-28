export function automationForm(form) {
  const fields = form.elements
  const interval = form.querySelector('[data-interval]')

  function toggle() {
    interval.hidden = fields.trigger.value !== 'interval'
    fields.kind.disabled = !fields.previews.checked
    fields.exportFormats.disabled = !fields.imports.checked
  }

  return {
    toggle,
    set({ enabled, settings, defoldDestination = '' }) {
      fields.enabled.checked = enabled
      fields.trigger.value = settings.trigger
      fields.interval.value = settings.intervalMinutes
      fields.packageFolder.value = settings.packageFolder
      fields.maxPackageMiB.value = settings.maxPackageMiB ?? ''
      fields.imports.checked = settings.imports
      fields.exportFormats.value = settings.exportFormats
      fields.defoldDestination.value = defoldDestination
      fields.previews.checked = settings.previews
      fields.kind.value = settings.kind
      fields.duplicates.checked = settings.duplicates
      fields.assetCategory.value = settings.assetFilter.category
      fields.assetTag.value = settings.assetFilter.tag
      fields.assetReview.value = settings.assetFilter.review
      for (const option of fields.format) option.checked = settings.formats.includes(option.value)
      toggle()
    },
    get() {
      return { enabled: fields.enabled.checked, defoldDestination: fields.defoldDestination.value.trim(), settings: {
        trigger: fields.trigger.value, intervalMinutes: fields.interval.valueAsNumber,
        formats: [...fields.format].filter(option => option.checked).map(option => option.value),
        packageFolder: fields.packageFolder.value,
        maxPackageMiB: fields.maxPackageMiB.value === '' ? null : fields.maxPackageMiB.valueAsNumber,
        imports: fields.imports.checked, exportFormats: fields.exportFormats.value,
        previews: fields.previews.checked, kind: fields.kind.value, duplicates: fields.duplicates.checked,
        assetFilter: { category: fields.assetCategory.value, tag: fields.assetTag.value, review: fields.assetReview.value },
      } }
    },
  }
}
