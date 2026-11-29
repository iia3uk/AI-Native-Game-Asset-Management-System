import { mountAssetRelations } from '../library/relations/index.js'
import { errorText } from './language.js'

export function mountViewerRelations(panel, { json, post, openPreview }) {
  return mountAssetRelations(panel, {
    json,
    loadGroup: ({ key }, signal) => json('/api/index/viewer/' + key, { signal }),
    openAsset: async (id, signal) => {
      const preview = await json('/api/index/assets/' + id + '/open', { ...post({}), signal })
      if (!signal.aborted) await openPreview(preview)
    },
    formatError: errorText,
  })
}
