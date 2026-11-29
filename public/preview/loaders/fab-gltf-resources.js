// The Fab HTTP route already confines these paths to a single unpacked pack.
// glTF dependencies need not be listed as selectable catalog entries.
export function fabGltfDependency(file, url, origin) {
  if (file.ext !== 'gltf' || url.origin !== origin || url.search || url.hash) return false
  const packPath = /^\/files\/(?:Unpacked|Previews)\/[a-f\d-]{36}\//i
  const source = packPath.exec(file.preview ?? '')
  const target = packPath.exec(url.pathname)
  return Boolean(source && target && source[0].toLowerCase() === target[0].toLowerCase())
}
