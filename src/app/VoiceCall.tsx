import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, PhoneOff, RotateCcw } from 'lucide-react'
import { AgentAvatar } from './AgentAvatar'
import { AGENT_STATUS, isWorking } from './agentStatus'
import type { AgentActivity } from './agentStatus'
import type { Agent } from './data'
import { describeHermesError } from '../lib/hermes'
import { speakText, stopSpeaking } from '../lib/speech'

type CallPhase = 'waiting' | 'listening' | 'transcribing' | 'thinking' | 'speaking' | 'error'

interface VoiceCallProps {
  agent: Agent
  activity?: AgentActivity
  busy: boolean
  transcribe?: (recording: Blob, signal: AbortSignal) => Promise<string>
  onSubmitUtterance: (text: string) => Promise<string>
  onClose: () => void
}

function formatCallDuration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return `${minutes}:${rest.toString().padStart(2, '0')}`
}

function audioContextConstructor() {
  const audioWindow = window as typeof window & {
    webkitAudioContext?: typeof AudioContext
  }
  return window.AudioContext ?? audioWindow.webkitAudioContext
}

/** Full-window hands-free voice call with the active agent. */
export function VoiceCall({
  agent,
  activity,
  busy,
  transcribe,
  onSubmitUtterance,
  onClose,
}: VoiceCallProps) {
  const [phase, setPhase] = useState<CallPhase>(busy ? 'waiting' : 'listening')
  const [muted, setMuted] = useState(false)
  const [error, setError] = useState('')
  const [userText, setUserText] = useState('')
  const [agentText, setAgentText] = useState('')
  const [startedAt] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())

  const generationRef = useRef(0)
  const abortTranscribeRef = useRef<AbortController | null>(null)
  const transcribeRef = useRef(transcribe)
  const submitRef = useRef(onSubmitUtterance)
  transcribeRef.current = transcribe
  submitRef.current = onSubmitUtterance

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => () => {
    generationRef.current += 1
    abortTranscribeRef.current?.abort()
    void stopSpeaking()
  }, [])

  useEffect(() => {
    if (phase === 'listening' && busy) setPhase('waiting')
    else if (phase === 'waiting' && !busy) setPhase('listening')
  }, [busy, phase])

  async function processBlob(blob: Blob) {
    const generation = generationRef.current
    const requestTranscription = transcribeRef.current
    if (!requestTranscription) {
      setError('Voice calls need a connected Hermes gateway.')
      setPhase('error')
      return
    }
    const controller = new AbortController()
    abortTranscribeRef.current = controller
    setError('')
    setPhase('transcribing')
    try {
      const text = (await requestTranscription(blob, controller.signal)).trim()
      if (generation !== generationRef.current) return
      if (!text) {
        setPhase('listening')
        return
      }
      setUserText(text)
      setPhase('thinking')
      const reply = await submitRef.current(text)
      if (generation !== generationRef.current) return
      setAgentText(reply)
      if (!reply.trim()) {
        setPhase('listening')
        return
      }
      setPhase('speaking')
      await speakText(reply)
      if (generation !== generationRef.current) return
      setPhase('listening')
    } catch (failure) {
      if (generation !== generationRef.current) return
      if (controller.signal.aborted) return
      setError(describeHermesError(failure))
      setPhase('listening')
    } finally {
      if (abortTranscribeRef.current === controller) abortTranscribeRef.current = null
    }
  }

  useEffect(() => {
    if (phase !== 'listening' || muted) return
    const requestTranscription = transcribeRef.current
    if (!requestTranscription) {
      setError('Voice calls need a connected Hermes gateway with speech transcription.')
      setPhase('error')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone recording is not available in this window.')
      setPhase('error')
      return
    }

    let cancelled = false
    let stream: MediaStream | null = null
    let audioContext: AudioContext | null = null
    let source: MediaStreamAudioSourceNode | null = null
    let recorder: MediaRecorder | null = null
    let chunks: Blob[] = []
    let timer = 0
    let finishing = false
    let speechDetected = false

    const release = () => {
      window.clearInterval(timer)
      if (stream) {
        stream.getTracks().forEach((track) => track.stop())
        stream = null
      }
      source?.disconnect()
      source = null
      if (audioContext) {
        const current = audioContext
        audioContext = null
        void current.close().catch(() => undefined)
      }
    }

    const begin = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        })
      } catch {
        if (!cancelled) {
          setError('Microphone access was denied. Allow microphone access for Hermes and try again.')
          setPhase('error')
        }
        return
      }
      if (cancelled) {
        release()
        return
      }
      const AudioContextCtor = audioContextConstructor()
      if (!AudioContextCtor) {
        release()
        setError('Audio analysis is not available in this window.')
        setPhase('error')
        return
      }
      try {
        audioContext = new AudioContextCtor()
        if (audioContext.state === 'suspended') await audioContext.resume().catch(() => undefined)
      } catch {
        release()
        setError('Could not start audio analysis.')
        setPhase('error')
        return
      }
      if (cancelled) {
        release()
        return
      }
      source = audioContext.createMediaStreamSource(stream)
      const analyser = audioContext.createAnalyser()
      analyser.fftSize = 1024
      analyser.smoothingTimeConstant = 0.2
      source.connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      const ambient: number[] = []
      let threshold = 0.028
      let speechStartedAt = 0
      let silenceAt = 0

      const startRecorder = () => {
        if (!stream || recorder) return
        let next: MediaRecorder
        try {
          next = new MediaRecorder(stream)
        } catch {
          release()
          setError('Could not start recording audio.')
          setPhase('error')
          return
        }
        chunks = []
        recorder = next
        next.ondataavailable = ({ data }) => {
          if (data.size) chunks.push(data)
        }
        next.onstop = () => {
          if (cancelled) return
          release()
          const blob = new Blob(chunks, {
            type: next.mimeType || chunks[0]?.type || 'audio/webm',
          })
          chunks = []
          if (!speechDetected || blob.size < 256) {
            setPhase('listening')
            return
          }
          void processBlob(blob)
        }
        try {
          next.start()
        } catch {
          release()
          setError('Could not start recording audio.')
          setPhase('error')
        }
      }

      const finishSpeech = () => {
        if (finishing) return
        finishing = true
        window.clearInterval(timer)
        if (recorder && recorder.state !== 'inactive') {
          try {
            recorder.stop()
          } catch {
            release()
            setPhase('listening')
          }
        } else {
          release()
          setPhase('listening')
        }
      }

      timer = window.setInterval(() => {
        if (cancelled || finishing) return
        analyser.getFloatTimeDomainData(samples)
        let sum = 0
        for (let index = 0; index < samples.length; index += 1) {
          sum += samples[index] * samples[index]
        }
        const rms = Math.sqrt(sum / samples.length)
        const stamp = performance.now()
        if (!speechDetected && ambient.length < 10) {
          ambient.push(rms)
          const average = ambient.reduce((total, value) => total + value, 0) / ambient.length
          threshold = Math.max(0.018, Math.min(0.055, average * 3.2))
          return
        }
        if (rms > threshold) {
          if (!speechDetected) {
            speechDetected = true
            speechStartedAt = stamp
            startRecorder()
          }
          silenceAt = 0
        } else if (speechDetected) {
          if (!silenceAt) silenceAt = stamp
          if (stamp - silenceAt > 900) finishSpeech()
        }
        if (speechDetected && stamp - speechStartedAt > 30_000) finishSpeech()
      }, 70)
    }

    void begin()

    return () => {
      cancelled = true
      finishing = true
      window.clearInterval(timer)
      if (recorder) {
        recorder.onstop = null
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop()
          } catch {
            /* ignore */
          }
        }
        recorder = null
      }
      release()
    }
  }, [phase, muted])

  function hangUp() {
    generationRef.current += 1
    abortTranscribeRef.current?.abort()
    void stopSpeaking()
    onClose()
  }

  const hangUpRef = useRef(hangUp)
  hangUpRef.current = hangUp
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        hangUpRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const callActivity: AgentActivity = phase === 'waiting'
    ? activity && isWorking(activity.status)
      ? activity
      : { status: 'working' }
    : phase === 'error'
      ? { status: 'error' }
      : phase === 'speaking'
        ? { status: 'composing' }
        : phase === 'thinking' || phase === 'transcribing'
          ? { status: 'thinking' }
          : muted
            ? { status: 'idle' }
            : { status: 'listening' }

  const statusLabel = phase === 'waiting'
    ? AGENT_STATUS[callActivity.status].label
    : phase === 'error'
      ? 'Call unavailable'
      : phase === 'transcribing'
        ? 'Transcribing…'
        : phase === 'thinking'
          ? 'Thinking…'
          : phase === 'speaking'
            ? 'Speaking…'
            : muted
              ? 'Microphone muted'
              : 'Listening…'

  return (
    <div
      className="voice-call"
      role="dialog"
      aria-modal="true"
      aria-label={`Voice call with ${agent.name}`}
      data-phase={phase}
      style={{ '--call-agent-color': agent.mascot.color } as React.CSSProperties}
    >
      <div className="voice-call-top">
        <span className="voice-call-duration tnum">{formatCallDuration(now - startedAt)}</span>
        <span className="voice-call-langs">Русский · English</span>
      </div>

      <div className="voice-call-stage">
        <div className={`voice-call-avatar is-${callActivity.status}`}>
          <span className="voice-call-avatar-glow" aria-hidden="true" />
          <AgentAvatar agent={agent} activity={callActivity} size={224} />
        </div>
        <h1 className="voice-call-name">{agent.name}</h1>
        <p className="voice-call-status" role="status" aria-live="polite">{statusLabel}</p>
        {error ? <p className="voice-call-error" role="alert">{error}</p> : null}
        {phase === 'error' ? (
          <button
            type="button"
            className="voice-call-retry"
            onClick={() => {
              setError('')
              setMuted(false)
              setPhase(busy ? 'waiting' : 'listening')
            }}
          >
            <RotateCcw size={14} strokeWidth={1.7} aria-hidden="true" />
            Try again
          </button>
        ) : null}

        <div className="voice-call-captions" aria-live="polite">
          {userText ? (
            <p className="voice-call-caption">
              <span>You</span>
              {userText}
            </p>
          ) : null}
          {agentText ? (
            <p className="voice-call-caption voice-call-caption-agent">
              <span>{agent.name}</span>
              {agentText}
            </p>
          ) : null}
        </div>
      </div>

      <div className="voice-call-controls">
        <div className="voice-call-action">
          <button
            type="button"
            className={`voice-call-control${muted ? ' is-active' : ''}`}
            aria-pressed={muted}
            aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
            title={muted ? 'Unmute microphone' : 'Mute microphone'}
            onClick={() => setMuted((current) => !current)}
          >
            {muted ? (
              <MicOff size={25} strokeWidth={1.7} aria-hidden="true" />
            ) : (
              <Mic size={25} strokeWidth={1.7} aria-hidden="true" />
            )}
          </button>
          <span className="voice-call-control-label">{muted ? 'Unmute' : 'Mute'}</span>
        </div>
        <div className="voice-call-action">
          <button
            type="button"
            className="voice-call-control voice-call-hangup"
            aria-label="Hang up"
            title="Hang up"
            onClick={hangUp}
          >
            <PhoneOff size={27} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <span className="voice-call-control-label">Hang up</span>
        </div>
      </div>
    </div>
  )
}
