export function setLanguage(webContents, locale) {
  return webContents.executeJavaScript(
    "document.querySelector('#index-language').value = " + JSON.stringify(locale) +
    "; document.querySelector('#index-language').dispatchEvent(new Event('change'))"
  )
}
