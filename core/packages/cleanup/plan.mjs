import { createHash } from 'node:crypto'
import { dirname, isAbsolute, relative } from 'node:path'
import { lstat, realpath } from 'node:fs/promises'
import { checkedPath, fileInfo, inside, portablePath } from '../../files/asset-files.mjs'
import { sameSource } from '../../files/hash.mjs'
import { readPackageDocument, readPackageResult } from '../manifest-page.mjs'
import { cleanupCandidates, cleanupEligibility, cleanupEngine } from './candidates.mjs'
import { verifiedCleanupFile } from './files.mjs'
import { cleanupProjectProtected } from './project-guard.mjs'

const hash = text => createHash('sha256').update(text).digest('hex')

async function parentIdentity(file) {
  const parent = dirname(file.path)
  if (!await checkedPath(parent, parent)) return null
  const stat = await lstat(parent)
  return stat.isDirectory() ? stat : null
}

export async function planPackageCleanup({ imports, protectedRoots, job, source, signal }) {
  if (job?.type !== 'package-import' || job.status !== 'completed' || !isAbsolute(source ?? '') ||
      job.result?.report?.status === 'no-compatible-inputs') return null
  const result = await readPackageResult(imports, job)
  if (!result) return null
  const manifest = result.manifest.data
  const format = job.result.report?.packageFormat ?? manifest.source.format
  const engine = cleanupEngine(format)
  if (!engine) return null
  const dependencies = await readPackageDocument(result.directory, 'dependencies')
  const identity = { engine, source, output: result.directory }
  const eligibility = cleanupEligibility(format, result.assets,
    dependencies && hash(dependencies.text) === manifest.dependenciesSha256 && dependencies.data?.dependencies)
  const protectedPaths = await Promise.all([...protectedRoots, result.root].map(path => realpath(path).catch(() => path)))
  const files = []
  let protectedFiles = 0
  if (eligibility !== 'requires-review') return { ...identity, eligibility, files, bytes: 0 }
  const sources = new Set(result.assets.map(asset => asset.sourcePath))
  if (job.result.report.total !== result.assets.length || sources.size !== result.assets.length) {
    return { ...identity, eligibility: 'partial', files, bytes: 0 }
  }
  const docs = await Promise.all([
    verifiedCleanupFile(result.directory, 'manifest.json', { sha256: hash(result.manifest.text) }, signal),
    verifiedCleanupFile(result.directory, 'dependencies.json', { sha256: manifest.dependenciesSha256 }, signal),
  ])
  if (docs.some(file => !file)) return { ...identity, eligibility: 'dependencies-missing', files, bytes: 0 }
  const inspectedDirectories = new Map()
  for await (const candidate of cleanupCandidates(format, source, manifest, result.assets,
    job.result.report?.selectedDirectory, signal)) {
    const original = await verifiedCleanupFile(candidate.root, candidate.path, candidate, signal)
    if (!original) continue
    if (protectedPaths.some(path => inside(path, original.path)) ||
        await cleanupProjectProtected(original.path, signal, inspectedDirectories)) {
      protectedFiles++
      continue
    }
    const originalParent = await parentIdentity(original)
    if (!originalParent) continue
    const backups = []
    for (const backup of candidate.backups) {
      const file = await verifiedCleanupFile(result.directory, backup.path, backup, signal)
      if (!file) break
      backups.push(file)
    }
    if (backups.length === candidate.backups.length && backups[0].sha256 === original.sha256 &&
        (backups[0].info.dev !== original.info.dev || backups[0].info.ino !== original.info.ino)) {
      files.push({ original, originalParent, root: candidate.root, backups, docs, output: result.directory })
    }
  }
  return { ...identity, eligibility: files.length ? 'eligible-for-trash' : protectedFiles ? 'protected' : 'not-eligible', files,
    bytes: files.reduce((sum, file) => sum + file.original.info.size, 0) }
}

async function stillCurrent(root, file) {
  const current = await fileInfo(root, file.path)
  return current && sameSource(current.info, file.info)
}

export async function trashPackageSources(plan, trash, signal, journal = {}) {
  const progress = { moved: 0, skipped: 0, bytes: 0 }
  for (const file of plan.files) {
    signal.throwIfAborted()
    const allowed = await recheckCandidate(file, signal).catch(() => {
      signal.throwIfAborted()
      return false
    })
    let outcome = 'verification-failed'
    if (allowed) {
      journal.attempting?.(file.original.path)
      signal.throwIfAborted()
      try {
        outcome = 'source-changed'
        if (await currentOriginal(file)) {
          await trash(file.original.path)
          outcome = 'moved'
        }
      } catch {
        signal.throwIfAborted()
        if (!await currentOriginal(file)) throw new Error('Unable to confirm whether the source was moved')
        outcome = 'recycle-failed'
      }
    }
    if (outcome === 'moved') {
      progress.moved++
      progress.bytes += file.original.info.size
    } else progress.skipped++
    journal.settled?.(file.original.path, outcome, { ...progress })
  }
  return progress
}

async function recheckCandidate({ original, originalParent, root, backups, docs, output }, signal) {
  for (const backup of [...docs, ...backups]) {
    signal.throwIfAborted()
    if (!await verifyAgain(output, backup, signal)) return false
  }
  if (await cleanupProjectProtected(original.path, signal) || !await verifyAgain(root, original, signal)) return false
  return currentOriginal({ original, originalParent, root })
}

async function currentOriginal({ original, originalParent, root }) {
  const parent = await parentIdentity(original)
  return parent?.dev === originalParent.dev && parent.ino === originalParent.ino && await stillCurrent(root, original)
}

async function verifyAgain(root, file, signal) {
  const checked = await verifiedCleanupFile(root, portablePath(relative(root, file.path)),
    { size: file.info.size, sha256: file.sha256 }, signal)
  return checked && sameSource(checked.info, file.info)
}
