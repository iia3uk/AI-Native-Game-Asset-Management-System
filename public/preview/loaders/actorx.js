export async function withActorXPreview(file, folder, signal) {
  if (!file.actorXPreview || !folder?.id) return file
  try {
    const response = await fetch(`/api/folder/${folder.id}/actorx/${file.id}`, { signal })
    if (!response.ok) return file
    const { document } = await response.json()
    return document?.animations?.length ? { ...file, actorXDocument: document } : file
  } catch {
    return file
  }
}
