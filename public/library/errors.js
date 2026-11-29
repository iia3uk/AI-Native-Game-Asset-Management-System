import { commonEnglishErrors, localizedError } from '../shared/error-labels.js'

const english = {
  ...commonEnglishErrors,
  'index-folder-unavailable': 'The library folder is unavailable. Check the path and try again.',
  'index-library-disconnected': 'The library is disconnected.',
  'index-asset-unavailable': 'A selected asset is unavailable. Refresh the selection.',
  'index-asset-missing': 'The asset is missing from the index.',
  'index-metadata-text': 'A text field has an invalid value.',
  'index-metadata-tags': 'Each file can have up to 32 tags.',
  'index-metadata-tag-limit': ({ name }) => 'The file “' + name + '” exceeds the 32-tag limit.',
  'index-metadata-review': 'Select a valid review status.',
  'index-metadata-batch-input': 'Enter changes. Each tag must have a single action.',
  'quality-preset-missing': 'The quality profile was not found.',
  'quality-profile-changed': 'The profile changed. Reopen the limit editor to load the saved version.',
}

export function libraryError(error, locale) {
  return localizedError(error, locale, english)
}
