import { join, relative } from 'node:path'
import { inside, pathKey, portablePath } from '../files/asset-files.mjs'
import { unrealContentFormat, watchedFormatByExtension, watchedPackageRecipe } from '../packages/watch-formats.mjs'

function candidates({ id, root }, formats, ignoredPaths, { packageFolder, maxPackageMiB, unityEditorVersion = '' } = {}) {
  if (ignoredPaths.some(path => inside(path, root))) return null
  const extensions = formats.flatMap(format => watchedPackageRecipe(format)?.extensions ?? [])
  const args = []
  const sections = []
  if (extensions.length) sections.push(fileCandidates(id, root, extensions, ignoredPaths, {
    packageFolder, maxPackageMiB, unityEditorVersion,
  }, args))
  if (formats.includes(unrealContentFormat)) {
    const path = packageFolder || '.'
    const directory = join(root, path)
    if (!ignoredPaths.some(ignored => inside(ignored, directory) || inside(directory, ignored))) {
      args.push(id, pathKey(path), maxPackageMiB == null ? null : maxPackageMiB * 1024 ** 2)
      sections.push(`
        SELECT 0 AS rowid, library_id, path_key, path, 'unreal-content' AS ext, '' AS editor_version, source_key,
          NULL AS contents_hash, NULL AS resources
        FROM watched_unreal_content
        WHERE library_id = ? AND path_key = ? AND size <= COALESCE(?, size)`)
    }
  }
  if (!sections.length) return null
  const sources = sections.join(' UNION ALL ')
  const sql = formats.includes('unityfs') ? 'WITH sources AS MATERIALIZED (' + sources + '), ' + groupedBundles :
    'WITH candidates AS (' + sources + ')'
  return { args, sql }
}

// Suppress a bundle only if another eligible source contains its exact bytes
// and the full set of its companions. Equal groups pick one anchor by path.
// Sources are scoped to one library. TEXT affinity lets SQLite index the JSON-derived keys.
const groupedBundles = `
  bundle_links AS MATERIALIZED (
    SELECT owner.*, CAST(json_extract(link.value, '$.bundlePathKey') AS TEXT) AS child_key,
      CAST(json_extract(link.value, '$.sha256') AS TEXT) AS child_hash
    FROM sources owner CROSS JOIN json_each(owner.resources) link
    WHERE owner.ext IN ('bundle', 'unity3d') AND child_key IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM package_watch_imports previous JOIN processing_jobs job ON job.id = previous.job_id
        WHERE previous.library_id = owner.library_id AND previous.path_key = owner.path_key
          AND previous.source_key = owner.source_key AND previous.editor_version = owner.editor_version
          AND job.status = 'failed'
      )
  ),
  candidates AS (
    SELECT source.* FROM sources source
    WHERE source.ext NOT IN ('bundle', 'unity3d') OR NOT EXISTS (
      SELECT 1 FROM bundle_links owner
      WHERE owner.child_key = source.path_key AND owner.child_hash = source.contents_hash
        AND (json_array_length(owner.resources) > COALESCE(json_array_length(source.resources), 0)
          OR (json_array_length(owner.resources) = json_array_length(source.resources) AND owner.path_key < source.path_key))
        AND NOT EXISTS (
          SELECT 1 FROM json_each(source.resources) required
          WHERE NOT (json_extract(required.value, '$.bundlePathKey') IS owner.path_key
            AND json_extract(required.value, '$.sha256') IS owner.contents_hash)
            AND NOT EXISTS (
              SELECT 1 FROM json_each(owner.resources) sibling
              WHERE json_extract(sibling.value, '$.bundlePathKey') = json_extract(required.value, '$.bundlePathKey')
                AND json_extract(sibling.value, '$.sha256') = json_extract(required.value, '$.sha256')
            )
        )
    )
  )
`

function fileCandidates(id, root, extensions, ignoredPaths, { packageFolder, maxPackageMiB, unityEditorVersion }, args) {
  const excluded = ignoredPaths.filter(path => inside(root, path)).map(path => pathKey(portablePath(relative(root, path))) + '/')
  const prefix = packageFolder && pathKey(packageFolder) + '/'
  const filters = excluded.map(() => 'AND substr(a.path_key, 1, length(?)) <> ?')
  args.push(unityEditorVersion, id, ...extensions, ...excluded.flatMap(path => [path, path]))
  if (prefix) {
    filters.push('AND substr(a.path_key, 1, length(?)) = ?')
    args.push(prefix, prefix)
  }
  if (maxPackageMiB != null) {
    // IoStore includes its TOC in resources. Unity records only companions there.
    filters.push(`AND (CASE WHEN a.ext = 'utoc' AND s.resources IS NOT NULL THEN 0 ELSE a.size END)
      + COALESCE((SELECT sum(json_extract(value, '$.size')) FROM json_each(s.resources)), 0) <= ?`)
    args.push(maxPackageMiB * 1024 ** 2)
  }
  return `
    SELECT a.rowid, a.library_id, a.path_key, a.path, a.ext,
      CASE WHEN a.ext = 'unitypackage' THEN ? ELSE '' END AS editor_version,
      CASE WHEN a.ext IN ('asset', 'assets', 'sharedassets', 'utoc') THEN s.source_key
           WHEN a.ext IN ('bundle', 'unity3d') THEN COALESCE(s.source_key, a.hash) ELSE a.hash END AS source_key,
      a.hash AS contents_hash, s.resources
    FROM assets a LEFT JOIN watched_package_sources s ON s.asset_id = a.id
    WHERE a.library_id = ? AND a.ext IN ('unitypackage', 'bundle', 'unity3d', 'pak', 'asset', 'assets', 'sharedassets', 'utoc')
      AND a.ext IN (${extensions.map(() => '?').join(', ')}) AND a.missing_since IS NULL AND a.hash IS NOT NULL
      ${filters.join(' ')}
  `
}

const librarySql = 'SELECT id, root FROM libraries WHERE id = ? AND enabled = 1'
const unclaimed = `c.source_key IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM package_watch_imports w WHERE w.library_id = c.library_id AND w.path_key = c.path_key
    AND w.source_key = c.source_key AND w.editor_version = c.editor_version
)`

export function hasWatchedImportCandidate(db, scope, ignoredPaths) {
  const library = db.prepare(librarySql).get(scope.libraryId)
  const eligible = library && candidates(library, scope.formats, ignoredPaths, scope)
  return Boolean(eligible && db.prepare(eligible.sql + ' SELECT 1 FROM candidates c WHERE ' + unclaimed + ' LIMIT 1')
    .get(...eligible.args))
}

export function adoptWatchedImports(db, scope, ignoredPaths, runId, startedAt) {
  const library = db.prepare(librarySql).get(scope.libraryId)
  const eligible = library && candidates(library, scope.formats, ignoredPaths, scope)
  if (!eligible) return
  db.prepare(eligible.sql + `
    INSERT OR IGNORE INTO automation_run_jobs (run_id, job_id)
    SELECT ?, j.id FROM candidates c JOIN package_watch_imports w
      ON w.library_id = c.library_id AND w.path_key = c.path_key AND w.source_key = c.source_key
        AND w.editor_version = c.editor_version
    JOIN processing_jobs j ON j.id = w.job_id
    WHERE j.export_formats = ? AND (j.created_at >= ? OR j.status IN ('pending','running'))`)
    .run(...eligible.args, runId, scope.exportFormats, new Date(startedAt).toISOString())
}

export function queueWatchedPackages(db, slots, ignoredPaths, enqueue, scope = null) {
  if (slots <= 0) return 0
  const libraries = scope ? db.prepare(librarySql).all(scope.libraryId)
    : db.prepare(`SELECT DISTINCT l.id, l.root FROM libraries l JOIN package_watch_libraries w ON w.library_id = l.id
      WHERE l.enabled = 1 ORDER BY l.id`).all()
  const settings = db.prepare('SELECT format FROM package_watch_libraries WHERE library_id = ?')
  const remember = db.prepare(`INSERT INTO package_watch_imports
    (library_id, path_key, source_path, source_key, job_id, format, editor_version) VALUES (?, ?, ?, ?, ?, ?, ?)`)
  let queued = 0
  for (const library of libraries) {
    const { id, root } = library
    const formats = scope?.formats ?? settings.all(id).map(row => row.format)
    const eligible = candidates(library, formats, ignoredPaths, scope ?? undefined)
    if (!eligible) continue
    const find = db.prepare(eligible.sql + `
      SELECT c.rowid, c.path_key AS pathKey, c.path, c.source_key AS sourceKey, c.ext, c.editor_version AS editorVersion
      FROM candidates c
      WHERE c.rowid > ? AND ${unclaimed} ORDER BY c.rowid LIMIT ?`)
    let cursor = -1
    while (queued < slots) {
      const page = find.all(...eligible.args, cursor, slots - queued)
      if (!page.length) break
      for (const candidate of page) {
        cursor = candidate.rowid
        const format = candidate.ext === unrealContentFormat ? unrealContentFormat : watchedFormatByExtension.get(candidate.ext)
        const { editorVersion } = candidate
        const job = enqueue(join(root, candidate.path), candidate.sourceKey,
          scope?.exportFormats ?? watchedPackageRecipe(format).formats, editorVersion)
        if (!job) continue
        remember.run(id, candidate.pathKey, candidate.path, candidate.sourceKey, job.id, format, editorVersion)
        queued++
      }
    }
    if (queued >= slots) break
  }
  return queued
}
