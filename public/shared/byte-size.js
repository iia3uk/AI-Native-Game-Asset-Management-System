const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']

export function byteSize(value, locale) {
  const unit = value > 0 ? Math.min(units.length - 1, Math.floor(Math.log2(value) / 10)) : 0
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value / 1024 ** unit) + ' ' + units[unit]
}
