class IndexError extends Error {
  constructor(message, options) {
    super(message, options)
    if (options?.code) this.code = options.code
    if (options?.details) this.details = options.details
  }
}

export class IndexInputError extends IndexError {}
export class IndexConflictError extends IndexError {}
