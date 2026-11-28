const images = ['png', 'jpg', 'jpeg']
const audio = ['wav', 'ogg']
const gltf = ['glb', 'gltf']
export const handoffAssetLimit = 100

const profiles = {
  defold: { folder: 'assets/asset-viewer', models: gltf, images, audio },
  unity: { folder: 'Assets/AssetViewer', models: ['fbx', 'obj'], images, audio },
  unreal: { folder: 'Import', models: ['fbx', 'obj'], images, audio },
  godot: { folder: 'assets/asset-viewer', models: [...gltf, 'obj'], images, audio },
  other: { folder: 'Media', models: [...gltf, 'fbx', 'obj'], images, audio },
}

export const handoffProfile = engine => profiles[engine]
