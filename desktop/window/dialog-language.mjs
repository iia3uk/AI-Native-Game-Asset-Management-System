const languages = {
  ru: {
    folder: 'Выберите папку',
    choose: 'Выбрать папку',
    archiveSave: 'Выберите папку для архива исходников',
    archiveVerify: 'Выберите папку Archive с файлом archive.json',
    cleanupTitle: engine => 'Очистка исходников ' + engine,
    cleanupMessage: 'Перенести обработанные исходники в корзину?',
    extraFiles: amount => 'и ещё ' + amount,
    cleanupSize: (files, size) => files + ' файл(ов) · ' + size + ' МиБ',
    cleanupDetail: 'Проверенная нативная копия останется в библиотеке. Доступность файлов в системной корзине зависит от Windows.',
    keep: 'Оставить файлы',
    recycle: 'Перенести в корзину',
  },
  en: {
    folder: 'Choose a folder',
    choose: 'Select folder',
    archiveSave: 'Choose a folder for the source archive',
    archiveVerify: 'Select the Archive folder containing archive.json',
    cleanupTitle: engine => engine + ' source cleanup',
    cleanupMessage: 'Move processed source files to the Recycle Bin?',
    extraFiles: amount => 'and ' + amount + ' more',
    cleanupSize: (files, size) => files + (files === 1 ? ' file' : ' files') + ' · ' + size + ' MiB',
    cleanupDetail: 'A verified native copy will stay in the library. Windows controls whether files are recoverable from the Recycle Bin.',
    keep: 'Keep files',
    recycle: 'Move to Recycle Bin',
  },
}

export function desktopFailure(ru, en, options) {
  return Object.assign(new Error(ru, options), { englishMessage: en })
}

export const desktopDialogLocale = value => value === 'en' ? 'en' : 'ru'
export const desktopDialogText = value => languages[desktopDialogLocale(value)]

export function chooseDirectoryOptions(locale, title = 'folder') {
  const text = desktopDialogText(locale)
  return { title: text[title], buttonLabel: text.choose, properties: ['openDirectory'] }
}
