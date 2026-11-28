import { IndexInputError } from '../../index/index-errors.mjs'

export function automationError(code, message, ErrorType = IndexInputError) {
  const error = new ErrorType(message)
  error.code = 'automation-' + code
  return error
}
