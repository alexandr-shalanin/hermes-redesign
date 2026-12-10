import { useEffect, useRef, useState } from 'react'
import { describeHermesError } from '../lib/hermes'

interface BrowserRecognition {
  lang: string
  continuous: boolean
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type Transcribe = (recording: Blob, signal: AbortSignal) => Promise<string>
type VoiceState = 'idle' | 'starting' | 'listening' | 'transcribing'
const RECORDING_LIMIT_MS = 5 * 60 * 1000

export function useChatDictation(transcribe: Transcribe | undefined, onTranscript: (text: string) => void) {
  const [state, setState] = useState<VoiceState>('idle')
  const [error, setError] = useState('')
  const current = useRef<{ abort: () => void; stop?: () => void } | null>(null)

  useEffect(() => () => {
    current.current?.abort()
    current.current = null
  }, [])

  function startBrowserVoice() {
    const speech = window as Window & {
      SpeechRecognition?: new () => BrowserRecognition
      webkitSpeechRecognition?: new () => BrowserRecognition
    }
    const Recognition = speech.SpeechRecognition ?? speech.webkitSpeechRecognition
    if (!Recognition) throw new Error('Dictation needs a connected Hermes gateway or a browser with speech recognition.')

    const recognizer = new Recognition()
    recognizer.lang = navigator.language
    recognizer.continuous = true
    const voice = { abort: () => recognizer.abort(), stop: () => recognizer.stop() }
    current.current = voice
    recognizer.onresult = ({ resultIndex, results }) => {
      if (current.current !== voice) return
      const text = Array.from(results).slice(resultIndex).map((result) => result[0]?.transcript ?? '').join(' ').trim()
      if (text) onTranscript(text)
    }
    recognizer.onerror = ({ error: reason }) => {
      if (current.current === voice) setError(`Dictation failed (${reason}).`)
    }
    recognizer.onend = () => {
      if (current.current !== voice) return
      current.current = null
      setState('idle')
    }
    recognizer.start()
    setState('listening')
  }

  async function startGatewayVoice(requestTranscription: Transcribe) {
    const controller = new AbortController()
    const voice: NonNullable<typeof current.current> = { abort: () => controller.abort() }
    current.current = voice
    setState('starting')
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      throw new Error('Microphone recording requires a supported browser on HTTPS or localhost.')
    }

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const release = () => stream.getTracks().forEach((track) => track.stop())
    if (controller.signal.aborted) {
      release()
      return
    }
    voice.abort = () => {
      controller.abort()
      release()
    }

    try {
      const recorder = new MediaRecorder(stream)
      const chunks: Blob[] = []
      const timeout = window.setTimeout(() => voice.stop?.(), RECORDING_LIMIT_MS)
      voice.abort = () => {
        controller.abort()
        window.clearTimeout(timeout)
        if (recorder.state !== 'inactive') recorder.stop()
        release()
      }
      voice.stop = () => {
        if (recorder.state === 'inactive') return
        recorder.stop()
        release()
        setState('transcribing')
      }
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data) }
      recorder.onerror = () => {
        if (current.current !== voice) return
        voice.abort()
        current.current = null
        setError('Could not record audio.')
        setState('idle')
      }
      recorder.onstop = async () => {
        window.clearTimeout(timeout)
        release()
        if (controller.signal.aborted) return
        setState('transcribing')
        try {
          const audio = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || 'audio/webm' })
          const text = audio.size ? await requestTranscription(audio, controller.signal) : ''
          if (controller.signal.aborted) return
          if (text) onTranscript(text)
          else setError('No speech detected. Try again.')
        } catch (reason) {
          if (!controller.signal.aborted) setError(describeHermesError(reason))
        } finally {
          if (current.current === voice) {
            current.current = null
            setState('idle')
          }
        }
      }
      recorder.start()
      setState('listening')
    } catch (reason) {
      voice.abort()
      throw reason
    }
  }

  async function toggle() {
    if (state === 'listening') {
      current.current?.stop?.()
      return
    }
    if (state !== 'idle') return

    setError('')
    try {
      if (transcribe) await startGatewayVoice(transcribe)
      else startBrowserVoice()
    } catch (reason) {
      if (!current.current && transcribe) return
      current.current?.abort()
      current.current = null
      setState('idle')
      setError(describeHermesError(reason))
    }
  }

  return { state, error, toggle }
}
