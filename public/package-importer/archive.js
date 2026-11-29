import { tr, importerLocale, showImporterText } from './language.js'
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
  const save = button(() => tr('Сохранить архив…', 'Save archive…'), () => void run('save'))
  const verify = button(() => tr('Проверить архив…', 'Verify archive…'), () => void run('verify'))
  const protection = element('p', () => tr('Исходный контейнер защищён от очистки. Проверка сверяет файлы архива с отпечатком импорта.', 'The source container is protected from cleanup. Verification checks the archived files against the import fingerprint.'))
  protection.className = 'notice'
  toolbar.append(save, verify)
  panel.append(element('summary', () => tr('Архив исходников', 'Source archive')), protection, toolbar, status)
  return panel

  async function run(action) {
    save.disabled = verify.disabled = true
    showImporterText(status, () => action === 'save' ? tr('Выбор папки и сохранение архива…', 'Choosing a folder and saving the archive…') : tr('Выбор папки и проверка архива…', 'Choosing a folder and verifying the archive…'))
    try {
      const result = await bridge.archiveSource(record.id, action)
      switch (result.status) {
        case 'saved':
        case 'verified':
          showImporterText(status, () => (result.status === 'saved' ? tr('Архив сохранён и проверен', 'Archive saved and verified') : tr('Целостность архива подтверждена', 'Archive integrity verified')) +
            tr(' · Файлов ', ' · Files: ') + result.files + ' · ' + sizeLabel(result.bytes, importerLocale()) +
            (result.missing?.length ? tr(' · Зависимости вне архива: ', ' · Dependencies outside the archive: ') + result.missing.join(', ') : '') +
            ' · ' + result.directory)
          break
        case 'cancelled': showImporterText(status, ''); break
        case 'busy': showImporterText(status, () => tr('Уже выполняется проверка архива.', 'An archive verification is already running.')); break
        default: showImporterText(status, () => result.message || tr('Операция с исходным архивом не выполнена.', 'The source archive operation failed.'))
      }
    } catch (error) {
      showImporterText(status, error.message)
    } finally { save.disabled = verify.disabled = false }
  }
}
