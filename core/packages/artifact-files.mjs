import { exportFolders } from '../conversion/artifacts.mjs'
import { packageHashPattern, validPackageSegment } from './source.mjs'

const artifactRoots = new Set(['Source', ...exportFolders])

export function packageFilePath(path) {
  if (typeof path !== 'string' || path.length > 4096) return false
  const segments = path.split('/')
  return segments.length > 1 && artifactRoots.has(segments[0]) &&
    segments.every(segment => validPackageSegment(segment, 255))
}

export function packageArtifactPaths(asset) {
  return [
    asset.output && { path: asset.output, sha256: asset.hash, size: asset.size, role: 'source' },
    asset.metadata && { path: asset.metadata, sha256: asset.metadataHash, role: 'source-metadata' },
    asset.preview && { path: asset.preview, sha256: asset.previewHash, role: 'preview' },
    asset.materialDescription && { ...asset.materialDescription, role: 'material' },
    asset.artifact, ...(Array.isArray(asset.exports) ? asset.exports : []),
  ].filter(file => file?.path)
}

export function recordedArtifact(file) {
  return packageFilePath(file.path) && typeof file.sha256 === 'string' && packageHashPattern.test(file.sha256)
}
