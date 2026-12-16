/**
 * Soft two-note chime when an agent finishes a reply.
 * Kept local to the client: no OS notifications and no sound files.
 */

let context: AudioContext | null = null

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!context) {
    const AudioContextCtor =
      window.AudioContext ??
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioContextCtor) return null
    try {
      context = new AudioContextCtor()
    } catch {
      return null
    }
  }
  return context
}

export function playAgentReplySound() {
  const audio = audioContext()
  if (!audio) return
  try {
    if (audio.state === 'suspended') void audio.resume().catch(() => undefined)
    const start = audio.currentTime + 0.01
    const notes = [
      { frequency: 659.25, offset: 0, duration: 0.2 },
      { frequency: 880, offset: 0.12, duration: 0.28 },
    ]
    for (const note of notes) {
      const oscillator = audio.createOscillator()
      const gain = audio.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(note.frequency, start + note.offset)
      gain.gain.setValueAtTime(0.0001, start + note.offset)
      gain.gain.exponentialRampToValueAtTime(0.075, start + note.offset + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.offset + note.duration)
      oscillator.connect(gain)
      gain.connect(audio.destination)
      oscillator.start(start + note.offset)
      oscillator.stop(start + note.offset + note.duration + 0.02)
    }
  } catch {
    /* audio may be blocked before the first user gesture */
  }
}
