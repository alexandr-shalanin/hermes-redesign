import { useSyncExternalStore } from 'react'
import ru from './ru.json'

const storageKey = 'hermes.ui.language'
const change = 'hermes-language-change'
type Language = 'en' | 'ru'
function initial(): Language {
  try { return localStorage.getItem(storageKey) === 'ru' ? 'ru' : 'en' }
  catch { return 'en' }
}

let language = initial()
document.documentElement.lang = language

function subscribe(update: () => void) {
  window.addEventListener(change, update)
  return () => window.removeEventListener(change, update)
}

export function useLanguage() {
  return useSyncExternalStore(subscribe, () => language)
}

export function toggleLanguage() {
  language = language === 'en' ? 'ru' : 'en'
  document.documentElement.lang = language
  try { localStorage.setItem(storageKey, language) } catch { /* session only */ }
  window.dispatchEvent(new Event(change))
}

export function displayTagline(value: string) {
  return value === 'A fresh agent, ready for a task.' || value === 'Routes your requests through the local core.'
    ? uiText(value) : value
}

// Only pass interface copy here. Never translate user content or API identifiers.
export function uiText(label: string): string {
  if (language === 'en') return label
  const key = label.replace(/\s+/g, ' ')
  return Object.hasOwn(ru, key) ? ru[key as keyof typeof ru] : label
}
