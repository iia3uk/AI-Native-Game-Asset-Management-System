export const commonEnglishErrors = {
  'asset-source-unavailable': 'The source file is unavailable.',
  'viewer-asset-unavailable': 'The file is unavailable in the index.',
  'file-unavailable': 'The folder or file is unavailable. Check the path and try again.',
  'quality-limits-required': 'Enter the quality limits.',
  'quality-setting-unknown': 'The quality setting is unknown.',
  'quality-setting-invalid': 'The quality setting has an invalid value.',
  'quality-limit-invalid': 'A technical budget limit is outside its allowed range.',
  'quality-limit-order': 'The minimum dimension exceeds the maximum dimension.',
}

export function localizedError(error, locale, english) {
  const message = locale === 'en' && Object.hasOwn(english, error.code) ? english[error.code] : null
  return typeof message === 'function' && error.details ? message(error.details) :
    typeof message === 'string' ? message : error.message
}
