export function defoldConfig(text) {
  const result = new Map()
  let section = ''
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const header = /^\s*\[([a-z0-9_]+)\]\s*$/i.exec(line)
    if (header) {
      section = header[1]
      continue
    }
    const entry = /^\s*([a-z0-9_]+)\s*=\s*(.*?)\s*$/i.exec(line)
    if (section && entry) result.set(section + '.' + entry[1], entry[2])
  }
  return result
}
