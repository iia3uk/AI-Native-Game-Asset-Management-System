import { importerLabel } from './language.js'
const formats = {
  unitypackage: ['Возможный Unity Package', 'Possible Unity package'],
  unityfs: 'UnityFS',
  'unity-serialized': ['Бинарный файл Unity', 'Unity binary file'],
  'unity-project': ['Проект Unity', 'Unity project'],
  'unity-upm': ['Пакет UPM', 'UPM package'],
  'unreal-pak': 'Unreal Pak',
  'unreal-iostore': 'Unreal IoStore',
  'unreal-project': ['Проект Unreal', 'Unreal project'],
  'unreal-content': ['Папка ресурсов Unreal', 'Unreal asset folder'],
  'unreal-asset': ['Ресурс Unreal', 'Unreal asset'],
}

export const formatLabel = format => Object.hasOwn(formats, format) ? importerLabel(formats, format) : format
export const isUnityBinary = format => format === 'unityfs' || format === 'unity-serialized'
export const isUnityFolder = format => format === 'unity-project' || format === 'unity-upm'
export const isUnrealLoose = format => ['unreal-project', 'unreal-content', 'unreal-asset'].includes(format)
export const isUnrealArchive = format => format === 'unreal-pak' || format === 'unreal-iostore'
