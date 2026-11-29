const recipes = {
  unitypackage: { extensions: ['unitypackage'], formats: 'fbx,glb' },
  unityfs: { extensions: ['bundle', 'unity3d'], formats: 'fbx,glb' },
  'unity-serialized': { extensions: ['asset', 'assets', 'sharedassets'], formats: 'fbx,glb' },
  'unreal-pak': { extensions: ['pak'], formats: 'fbx,glb' },
  'unreal-iostore': { extensions: ['utoc'], formats: 'fbx,glb' },
}

export const watchedPackageFormats = Object.keys(recipes)
export const unrealContentFormat = 'unreal-content'
export const automationPackageFormats = [...watchedPackageFormats, unrealContentFormat]
export const watchedPackageRecipe = format => Object.hasOwn(recipes, format) ? recipes[format] : undefined
export const watchedFormatByExtension = new Map(Object.entries(recipes)
  .flatMap(([format, recipe]) => recipe.extensions.map(extension => [extension, format])))
