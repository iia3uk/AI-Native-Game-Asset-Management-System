export function withIndexedGlb(webContents, name, inspect) {
  return webContents.executeJavaScript(`(async () => {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
    const name = ${JSON.stringify(name)}
    const response = await fetch('/api/index/search?q=' + encodeURIComponent(name))
    const { assets } = await response.json()
    const source = assets.find(asset => asset.name === name + '.glb')
    const opened = await fetch('/api/index/assets/' + source.id + '/open', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: '{}' })
    const { folder, fileId } = await opened.json()
    const model = folder.resources.find(file => file.id === fileId)
    const { scene } = await new GLTFLoader().loadAsync(model.url)
    return (${inspect})(scene)
  })()`)
}

export function readIndexedMaterials(webContents, name, materialInfo = material => ({
  physical: material.isMeshPhysicalMaterial === true, reflectionMap: Boolean(material.specularColorMap),
  transparent: material.transparent, opacity: material.opacity, depthWrite: material.depthWrite,
})) {
  const inspect = `scene => {
    const values = {}
    scene.traverse(node => {
      if (!node.isMesh) return
      for (const material of [].concat(node.material)) {
        values[material.name] = (${materialInfo})(material)
      }
    })
    return values
  }`
  return withIndexedGlb(webContents, name, inspect)
}
