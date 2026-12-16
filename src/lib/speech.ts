import { invoke, isTauri } from '@tauri-apps/api/core'

export type SpeechLanguage = 'ru' | 'en'

let stopFallbackSpeech: (() => void) | null = null

/** Strip markdown scaffolding so the voice reads words, not syntax. */
export function speechText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/[*_~]{1,3}/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Choose a Russian voice for Cyrillic replies and an English voice otherwise. */
export function detectSpeechLanguage(text: string): SpeechLanguage {
  return /[\u0400-\u04FF]/.test(text) ? 'ru' : 'en'
}

/**
 * Speak text locally. On the macOS desktop shell this uses the native `say`
 * command (so Russian text gets a Russian system voice); browsers fall back to
 * the Web Speech synthesis API. Resolves when playback ends or is stopped.
 */
export async function speakText(text: string, language?: SpeechLanguage): Promise<void> {
  const phrase = speechText(text)
  if (!phrase) return
  const lang = language ?? detectSpeechLanguage(phrase)

  if (isTauri()) {
    try {
      await invoke('speak_text', { text: phrase, language: lang })
      return
    } catch {
      /* fall through to the web speech fallback */
    }
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  const synth = window.speechSynthesis
  const utterance = new SpeechSynthesisUtterance(phrase)
  utterance.lang = lang === 'ru' ? 'ru-RU' : 'en-US'
  utterance.rate = 1.05
  const voices = synth.getVoices()
  const matching = voices.find((voice) => voice.lang.toLowerCase().startsWith(lang))
  if (matching) utterance.voice = matching

  await new Promise<void>((resolve) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      if (stopFallbackSpeech === finish) stopFallbackSpeech = null
      resolve()
    }
    stopFallbackSpeech = finish
    utterance.onend = finish
    utterance.onerror = finish
    synth.cancel()
    synth.speak(utterance)
  })
}

export async function stopSpeaking(): Promise<void> {
  try {
    if (isTauri()) await invoke('stop_speech')
  } catch {
    /* ignore */
  }
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
  } catch {
    /* ignore */
  }
  stopFallbackSpeech?.()
}
