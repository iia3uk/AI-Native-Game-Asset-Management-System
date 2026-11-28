import { sizeLabel } from '../catalog/format.js'
import { isUnityBinary, isUnrealArchive } from './formats.js'

export function packageArchiveControls({ bridge, record, element, button }) {
  const format = record.result.report.packageFormat ?? 'unitypackage'
  if (!bridge?.archiveSource || !(format === 'unitypackage' || isUnityBinary(format) || isUnrealArchive(format))) return null
  const panel = element('details')
  const toolbar = element('div')
  toolbar.className = 'index-toolbar'
  const status = element('p')
  status.setAttribute('role', 'status')
  status.className = 'notice'
  const save = button('Сохранить архив…', () => void run('save'))
  const verify = button('Проверить архив…', () => void run('verify'))
  const protection = element('p', 'Исходный контейнер защищён от очистки. Проверка сверяет файлы архива с отпечатком импорта.')
  protection.className = 'notice'
  toolbar.append(save, verify)
  panel.append(element('summary', 'Архив исходников'), protection, toolbar, status)
  return panel

  async function run(action) {
    save.disabled = verify.disabled = true
    status.textContent = action === 'save' ? 'Выбор папки и сохранение архива…' : 'Выбор папки и проверка архива…'
    try {
      const result = await bridge.archiveSource(record.id, action)
      switch (result.status) {
        case 'saved':
        case 'verified':
          status.textContent = (result.status === 'saved' ? 'Архив сохранён и проверен' : 'Целостность архива подтверждена') +
            ' · Файлов ' + result.files + ' · ' + sizeLabel(result.bytes) +
            (result.missing?.length ? ' · Зависимости вне архива: ' + result.missing.join(', ') : '') +
            ' · ' + result.directory
          break
        case 'cancelled': status.textContent = ''; break
        case 'busy': status.textContent = 'Уже выполняется проверка архива.'; break
        default: status.textContent = result.message || 'Операция с исходным архивом не выполнена.'
      }
    } catch (error) {
      status.textContent = error.message
    } finally { save.disabled = verify.disabled = false }
  }
}
