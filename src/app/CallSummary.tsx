import { Phone } from 'lucide-react'

function formatCallDuration(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes} min ${seconds} sec`
}

export function CallSummary({ durationMs }: { durationMs: number }) {
  const duration = formatCallDuration(durationMs)
  return (
    <div className="call-summary" role="note" aria-label={`Voice call, ${duration}`}>
      <span className="call-summary-icon" aria-hidden="true">
        <Phone size={15} strokeWidth={1.6} />
      </span>
      <span className="call-summary-label">Voice call</span>
      <span className="call-summary-duration tnum">{duration}</span>
    </div>
  )
}
