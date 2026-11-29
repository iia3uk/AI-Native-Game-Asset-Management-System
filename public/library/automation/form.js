import { defoldProfileField } from './defold-profile.js'

export function automationForm(form, text, number) {
  const fields = form.elements
  const interval = form.querySelector('[data-interval]')
  const unrealNote = form.querySelector('[data-unreal-content-note]')
  const editor = fields.unityEditorVersion
  const editorOff = editor.options[0]
  const profile = defoldProfileField(form)
  let versions = []

  function fillEditors(selected) {
    const choices = [...versions]
    if (selected && !choices.includes(selected)) choices.push(selected)
    editor.replaceChildren(editorOff, ...choices.map(version => new Option(version, version)))
    editor.value = selected
  }

  function toggle() {
    interval.hidden = fields.trigger.value !== 'interval'
    fields.kind.disabled = !fields.previews.checked
    fields.exportFormats.disabled = !fields.imports.checked
    editor.disabled = !fields.imports.checked || ![...fields.format].some(option => option.value === 'unitypackage' && option.checked)
    unrealNote.hidden = !fields.imports.checked || ![...fields.format].some(option => option.value === 'unreal-content' && option.checked)
    profile.render(text(), number)
  }

  return {
    toggle,
    setDefoldProjects: profile.setChoices,
    setEditors(next) {
      versions = [...new Set(next.filter(value => typeof value === 'string' && /^6000\.\d+\.\d+[fp]\d+(?:c\d+)?$/.test(value)))]
      fillEditors(editor.value)
    },
    set({ enabled, settings, defoldDestination = '', unityEditorVersion = '', defoldProfile, defoldProfileProject }) {
      fields.enabled.checked = enabled
      fields.trigger.value = settings.trigger
      fields.interval.value = settings.intervalMinutes
      fields.packageFolder.value = settings.packageFolder
      fields.maxPackageMiB.value = settings.maxPackageMiB ?? ''
      fields.imports.checked = settings.imports
      fields.exportFormats.value = settings.exportFormats
      fields.defoldDestination.value = defoldDestination
      profile.set(defoldProfile, defoldProfileProject)
      if (editor.value !== unityEditorVersion) fillEditors(unityEditorVersion)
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
      const defoldDestination = fields.defoldDestination.value.trim()
      return { enabled: fields.enabled.checked, defoldDestination,
        defoldProfileProject: defoldDestination ? fields.defoldProfileProject.value : '',
        unityEditorVersion: editor.value, settings: {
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
