import { projectError } from '../projects/errors.js'
import { localizedError } from '../shared/error-labels.js'
import { importerLocale } from './language.js'

const english = {
  'package-inspect-busy': 'A package or folder inspection is already running.',
  'package-inspect-timeout': 'The package or folder inspection timed out.',
  'package-directory-format': 'Choose a Unity project, UPM folder, Unreal project or Unreal Content folder.',
  'package-file-format': 'Choose a Unity package, UnityFS, a Unity binary, Unreal Pak, IoStore or Unreal asset.',
  'package-source-changed': 'The source package changed or became unavailable.',
  'package-path-required': 'Enter the full path to a local package file.',
  'package-path-unavailable': 'The package file is missing or unavailable.',
  'package-scoped-path-required': 'Choose a package inside the selected folder.',
  'package-scoped-path-unavailable': 'The package is no longer available in the selected folder.',
  'package-export-plan-required': 'Review the export plan before exporting files.',
  'package-export-plan-changed': 'The plan changed. Review it before exporting.',
  'package-export-timeout': 'The package export timed out.',
  'package-inspect-required': 'Inspect the package first.',
}

export function importerError(error) {
  const locale = importerLocale()
  return Object.hasOwn(english, error.code) ? localizedError(error, locale, english) : projectError(error, locale)
}
