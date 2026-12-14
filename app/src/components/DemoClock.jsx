import { useState } from 'react'
import { formatTime } from '../format.js'

// R3: demo clock bar. The engine moves "now" forward (setDemoClock) so a demo can show
// learning and heads-ups without waiting hours. It does not simulate anything in between:
// it only skips time. Always clearly labelled; never hidden while active.
const STEPS = [
  { min: 30, label: '30 min' },
  { min: 60, label: '1 hour' },
  { min: 120, label: '2 hours' },
  { min: 240, label: '4 hours' },
  { min: 480, label: '8 hours' },
  { min: 1440, label: '24 hours' },
]

export default function DemoClock({ dash, busy, onChange }) {
  const [step, setStep] = useState(60)
  const demo = dash?.demo
  const active = Boolean(demo?.active)
  const ahead = active ? formatOffset(demo.offsetMin) : null

  return (
    <div className={`demo-clock${active ? ' is-active' : ''}`} role="status">
      <span className="demo-clock-label">
        🕒 {active ? (
          <>
            Demo time <strong>{formatTime(dash.now)}</strong>
            <span className="small"> ({ahead} ahead of real time)</span>
          </>
        ) : (
          <>
            Skip ahead (demo)
            <span className="small muted"> · jump forward in time, e.g. after a dose, to see heads-ups and learning</span>
          </>
        )}
      </span>
      <span className="demo-clock-buttons">
        <select
          className="demo-clock-select"
          aria-label="How far to skip ahead"
          value={step}
          disabled={busy || !dash}
          onChange={(e) => setStep(Number(e.target.value))}
        >
          {STEPS.map((s) => (
            <option key={s.min} value={s.min}>{s.label}</option>
          ))}
        </select>
        <button className="btn-small" disabled={busy || !dash} onClick={() => onChange({ advanceMinutes: step })}>
          Skip ahead
        </button>
        <button className="btn-ghost" disabled={busy || !active} onClick={() => onChange({ reset: true })}>
          Back to real time
        </button>
      </span>
    </div>
  )
}

function formatOffset(min) {
  const d = Math.floor(min / 1440)
  const h = Math.floor((min % 1440) / 60)
  const m = min % 60
  return [d && `${d} d`, h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ') || '0 min'
}
