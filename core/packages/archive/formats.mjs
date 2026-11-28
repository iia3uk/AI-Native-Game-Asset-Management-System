const formats = new Set(['unitypackage', 'unityfs', 'unity-serialized', 'unreal-pak', 'unreal-iostore'])

export const isOriginalArchiveFormat = format => formats.has(format)
