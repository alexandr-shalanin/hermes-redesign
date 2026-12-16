import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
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

const METER_WEIGHTS = [0.35, 0.62, 0.9, 0.55, 0.78, 1, 0.7, 0.48, 0.82, 0.6, 0.4, 0.28]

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
  const [level, setLevel] = useState(0)
  const [hearing, setHearing] = useState(false)
  const [micSilent, setMicSilent] = useState(false)
  const [startedAt] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())

  const generationRef = useRef(0)
  const abortTranscribeRef = useRef<AbortController | null>(null)
  const resumeAudioRef = useRef<(() => void) | null>(null)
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
      setError('Voice calls need a connected Hermes gateway with speech transcription.')
      setPhase('error')
      return
    }
    const controller = new AbortController()
    abortTranscribeRef.current = controller
    setError('')
    setPhase('transcribing')
    let text = ''
    try {
      text = (await requestTranscription(blob, controller.signal)).trim()
    } catch (failure) {
      if (generation !== generationRef.current || controller.signal.aborted) return
      setError(`Couldn’t transcribe your voice: ${describeHermesError(failure)}`)
      setPhase('listening')
      return
    } finally {
      if (abortTranscribeRef.current === controller) abortTranscribeRef.current = null
    }
    if (generation !== generationRef.current) return
    if (!text) {
      setPhase('listening')
      return
    }
    setUserText(text)
    setPhase('thinking')
    let reply = ''
    try {
      reply = await submitRef.current(text)
    } catch (failure) {
      if (generation !== generationRef.current) return
      setError(`The agent couldn’t answer: ${describeHermesError(failure)}`)
      setPhase('listening')
      return
    }
    if (generation !== generationRef.current) return
    setAgentText(reply)
    if (!reply.trim()) {
      setPhase('listening')
      return
    }
    setPhase('speaking')
    try {
      await speakText(reply)
    } catch (failure) {
      if (generation === generationRef.current) {
        setError(`Couldn’t play the reply: ${describeHermesError(failure)}`)
      }
    }
    if (generation !== generationRef.current) return
    setPhase('listening')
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
    let timer = 0
    let finishing = false
    let speechDetected = false
    let preRollChunks: Blob[] = []
    let speechChunks: Blob[] = []
    let recorderType = 'audio/webm'

    setLevel(0)
    setHearing(false)
    setMicSilent(false)

    const release = () => {
      window.clearInterval(timer)
      if (stream) {
        stream.getTracks().forEach((track) => track.stop())
        stream = null
      }
      source?.disconnect()
      source = null
      resumeAudioRef.current = null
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
      } catch (failure) {
        if (!cancelled) {
          const name = failure instanceof DOMException ? failure.name : ''
          setError(
            name === 'NotAllowedError' || name === 'SecurityError'
              ? 'Microphone access was denied. Allow microphone access for Hermes in macOS System Settings → Privacy & Security → Microphone, then try again.'
              : 'Could not open the microphone. Check that one is connected and try again.',
          )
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
        const context = new AudioContextCtor()
        audioContext = context
        resumeAudioRef.current = () => {
          if (context.state === 'suspended') void context.resume().catch(() => undefined)
        }
        if (context.state === 'suspended') await context.resume().catch(() => undefined)
      } catch {
        release()
        setError('Could not start audio analysis.')
        setPhase('error')
        return
      }
      if (cancelled || !audioContext || !stream) {
        release()
        return
      }
      source = audioContext.createMediaStreamSource(stream)
      const analyser = audioContext.createAnalyser()
      analyser.fftSize = 2048
      analyser.smoothingTimeConstant = 0.2
      source.connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      const ambient: number[] = []
      let threshold = 0.006
      let smoothedLevel = 0
      let maxRms = 0
      let speechStartedAt = 0
      let silenceAt = 0
      let lastMeterAt = 0
      let openedAt = performance.now()
      let lastMeterValue = -1

      const startRecorder = () => {
        if (!stream || recorder) return
        let next: MediaRecorder
        try {
          next = new MediaRecorder(stream, { audioBitsPerSecond: 24_000 })
        } catch {
          try {
            next = new MediaRecorder(stream)
          } catch {
            release()
            setError('Could not start recording audio.')
            setPhase('error')
            return
          }
        }
        recorder = next
        recorderType = next.mimeType || 'audio/webm'
        next.ondataavailable = ({ data }) => {
          if (!data.size) return
          if (speechDetected) {
            speechChunks.push(data)
          } else {
            preRollChunks.push(data)
            if (preRollChunks.length > 5) preRollChunks.shift()
          }
        }
        next.onstop = () => {
          if (cancelled) return
          release()
          setHearing(false)
          const blob = new Blob(speechChunks, {
            type: recorderType || speechChunks[0]?.type || 'audio/webm',
          })
          speechChunks = []
          preRollChunks = []
          if (!speechDetected || blob.size < 256) {
            setPhase('listening')
            return
          }
          void processBlob(blob)
        }
        try {
          next.start(200)
        } catch {
          release()
          setError('Could not start recording audio.')
          setPhase('error')
        }
      }

      const finishSpeech = (submit: boolean) => {
        if (finishing) return
        finishing = true
        window.clearInterval(timer)
        setHearing(false)
        if (!submit) speechDetected = false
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

      startRecorder()
      if (!recorder) return

      openedAt = performance.now()
      timer = window.setInterval(() => {
        if (cancelled || finishing) return
        analyser.getFloatTimeDomainData(samples)
        let sum = 0
        let peak = 0
        for (let index = 0; index < samples.length; index += 1) {
          const value = samples[index]
          sum += value * value
          const absolute = Math.abs(value)
          if (absolute > peak) peak = absolute
        }
        const rms = Math.sqrt(sum / samples.length)
        if (rms > maxRms) maxRms = rms
        smoothedLevel = smoothedLevel * 0.55 + rms * 0.45
        const meterValue = Math.min(1, Math.round((smoothedLevel / 0.11) * 20) / 20)
        const stamp = performance.now()
        if (stamp - lastMeterAt > 80 && meterValue !== lastMeterValue) {
          lastMeterAt = stamp
          lastMeterValue = meterValue
          setLevel(meterValue)
        }
        if (stamp - openedAt > 2500) {
          setMicSilent((current) => {
            const silent = maxRms < 0.0015
            return current === silent ? current : silent
          })
        }
        if (!speechDetected && ambient.length < 8) {
          ambient.push(rms)
          const average = ambient.reduce((total, value) => total + value, 0) / ambient.length
          threshold = Math.max(0.0035, Math.min(0.045, average * 2.2 + 0.003))
          return
        }
        if (!speechDetected && rms > 0.0012) {
          setMicSilent(false)
        }
        const speaking = rms > threshold || (rms > threshold * 0.55 && peak > threshold * 3)
        if (speaking) {
          if (!speechDetected) {
            speechDetected = true
            speechStartedAt = stamp
            speechChunks = [...preRollChunks]
            setHearing(true)
          }
          silenceAt = 0
        } else if (speechDetected) {
          if (!silenceAt) silenceAt = stamp
          const silenceLimit = 850
          if (stamp - silenceAt > silenceLimit) finishSpeech(true)
        }
        if (speechDetected && stamp - speechStartedAt > 15_000) finishSpeech(true)
      }, 60)
    }

    void begin()

    return () => {
      cancelled = true
      finishing = true
      window.clearInterval(timer)
      setHearing(false)
      setLevel(0)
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
            : level > 0.2
              ? { status: 'listening' }
              : { status: 'idle' }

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
              : hearing
                ? 'Hearing you…'
                : 'Listening…'

  return (
    <div
      className="voice-call"
      role="dialog"
      aria-modal="true"
      aria-label={`Voice call with ${agent.name}`}
      data-phase={phase}
      data-hearing={hearing || undefined}
      style={{
        '--call-agent-color': agent.mascot.color,
        '--voice-level': level,
      } as CSSProperties}
      onPointerDown={() => resumeAudioRef.current?.()}
    >
      <div className="voice-call-top">
        <span className="voice-call-duration tnum">{formatCallDuration(now - startedAt)}</span>
        <span className="voice-call-langs">Русский · English</span>
      </div>

      <div className="voice-call-stage">
        <div className={`voice-call-avatar is-${callActivity.status}${hearing ? ' is-hearing' : ''}`}>
          <span className="voice-call-avatar-glow" aria-hidden="true" />
          <AgentAvatar agent={agent} activity={callActivity} size={224} />
        </div>
        <h1 className="voice-call-name">{agent.name}</h1>
        <p className="voice-call-status" role="status" aria-live="polite">{statusLabel}</p>

        {phase === 'listening' && !muted ? (
          <div className="voice-call-meter" aria-hidden="true">
            {METER_WEIGHTS.map((weight, index) => (
              <span
                key={index}
                style={{ transform: `scaleY(${Math.max(0.14, Math.min(1, level * weight * 1.9))})` }}
              />
            ))}
          </div>
        ) : null}

        {phase === 'listening' && !muted && micSilent ? (
          <p className="voice-call-hint">
            No microphone signal detected. Check macOS microphone permission for Hermes, then tap here to retry.
          </p>
        ) : null}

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
