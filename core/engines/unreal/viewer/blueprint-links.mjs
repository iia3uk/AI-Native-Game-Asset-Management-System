import { posix } from 'node:path'
import { editorPackage } from '../editor-package/tables.mjs'

const blueprintTypes = new Set(['Blueprint'])
const meshTypes = new Set(['StaticMesh', 'SkeletalMesh'])

export function unrealBlueprintLinks(bytes, version) {
  try {
    const table = editorPackage(bytes, version)
    if (!table?.topLevel(blueprintTypes)) return null
    const paths = new Set()
    for (let index = 1; index <= table.importCount && paths.size < 24; index++) {
      const entry = table.imported(-index)
      const parent = meshTypes.has(entry.type) && table.imported(entry.outer)
      if (parent?.type === 'Package' && parent.outer === 0 && parent.name.startsWith('/Game/') &&
          posix.basename(parent.name) === entry.name) paths.add(parent.name)
    }
    return [...paths]
  } catch (error) {
    if (error instanceof RangeError) return null
    throw error
  }
}
