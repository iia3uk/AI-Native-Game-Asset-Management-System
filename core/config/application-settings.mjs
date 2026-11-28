import { embeddingProvider } from '../catalog/embeddings/provider.mjs'
import { visionProvider } from '../catalog/vision/provider.mjs'
import { IndexConflictError, IndexInputError } from '../index/index-errors.mjs'
import { transaction } from '../index/index-schema.mjs'

const providers = {
  embedding: { prefix: 'ASSET_VIEWER_EMBEDDING', build: embeddingProvider },
  vision: { prefix: 'ASSET_VIEWER_VISION', build: visionProvider },
}
const fields = ['url', 'model', 'revision']
const defaults = { embedding: null, vision: null }

function providerEnvironment(prefix, config) {
  if (!config) return {}
  return Object.fromEntries(fields.map(field => [prefix + '_' + field.toUpperCase(), config[field]]))
}

function overrides(prefix, env) {
  return [...fields.map(field => field.toUpperCase()), 'API_KEY'].some(key => Boolean(env[prefix + '_' + key]?.trim()))
}

function validate(name, input) {
  if (input === null) return null
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !fields.includes(key)) || typeof input.url !== 'string' ||
      typeof input.model !== 'string' || (input.revision !== undefined && typeof input.revision !== 'string')) {
    throw new IndexInputError('Укажите адрес, модель и при необходимости ревизию провайдера.')
  }
  const config = { url: input.url.trim(), model: input.model.trim(), revision: input.revision?.trim() ?? '' }
  const { prefix, build } = providers[name]
  if (build(providerEnvironment(prefix, config)).state !== 'ready' || /[\x00-\x1f\x7f]/.test(config.url + config.revision)) {
    throw new IndexInputError('Проверьте адрес, модель и ревизию провайдера. Внешнему адресу требуется HTTPS.')
  }
  return config
}

export class ApplicationSettings {
  #db
  #read
  #write

  constructor(db) {
    this.#db = db
    this.#read = db.prepare('SELECT revision, providers FROM application_settings WHERE id = 1')
    this.#write = db.prepare(`INSERT INTO application_settings VALUES (1, ?, ?)
      ON CONFLICT (id) DO UPDATE SET revision = excluded.revision, providers = excluded.providers`)
  }

  #saved() {
    const row = this.#read.get()
    return row ? { revision: row.revision, configs: JSON.parse(row.providers) } : { revision: 0, configs: defaults }
  }

  provider(name, env = process.env) {
    const { prefix, build } = providers[name]
    if (overrides(prefix, env)) return build(env)
    return build(providerEnvironment(prefix, this.#saved().configs[name]))
  }

  get(env = process.env) {
    const { revision, configs } = this.#saved()
    return { revision, providers: Object.fromEntries(Object.entries(providers).map(([name, { prefix, build }]) => {
      const locked = overrides(prefix, env)
      const provider = build(locked ? env : providerEnvironment(prefix, configs[name]))
      return [name, { saved: configs[name], source: locked ? 'environment' : 'profile',
        effective: provider.status ?? { state: provider.state } }]
    })) }
  }

  save(input) {
    if (!input || !Number.isSafeInteger(input.revision) || input.revision < 0 ||
        !input.providers || typeof input.providers !== 'object' || Array.isArray(input.providers) ||
        !Object.keys(input.providers).length || Object.keys(input.providers).some(key => !Object.hasOwn(providers, key))) {
      throw new IndexInputError('Некорректные настройки.')
    }
    const updates = Object.fromEntries(Object.entries(input.providers).map(([name, config]) => [name, validate(name, config)]))
    return transaction(this.#db, () => {
      const { revision, configs } = this.#saved()
      if (input.revision !== revision) throw new IndexConflictError('Настройки уже изменились. Обновите форму.')
      this.#write.run(revision + 1, JSON.stringify({ ...configs, ...updates }))
      return this.get()
    })
  }
}
