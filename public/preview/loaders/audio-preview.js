import { tr } from '../../viewer/language.js'
const audioFormats = new Set(['wav', 'ogg'])

export const canPreviewAudio = file => Boolean(file?.preview && audioFormats.has(file.ext))

export function createAudioPreview({ container, audio, repeat }, onError) {
  let active
  const translate = () => {
    if (active) audio.setAttribute('aria-label', tr('Воспроизведение ', 'Play ') + active.name)
  }
  audio.loop = repeat.checked
  repeat.addEventListener('change', () => { audio.loop = repeat.checked })
  audio.addEventListener('error', () => {
    if (!container.hidden && audio.error) onError()
  })
  return {
    translate,
    clear() {
      if (container.hidden) return
      active = undefined
      container.hidden = true
      audio.removeAttribute('src')
      audio.load()
    },
    show(file) {
      if (!canPreviewAudio(file)) return false
      active = file
      translate()
      audio.src = file.preview
      container.hidden = false
      return true
    },
  }
}
