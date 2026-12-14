import { useState } from 'react'
import { formatTime } from '../format.js'

// Demo panel: everything demo-related in one place.
// - which data this is (a fictional patient, saved on this device) and when it was last updated
// - skip ahead (R3 demo clock): the engine moves "now" forward so a demo can show learning and
//   heads-ups without waiting hours. It only skips time; it doesn't simulate anything in between.
// - back to real time, and reset the demo patient
// Always clearly labelled; turns amber while the clock is ahead of real time.
const STEPS = [
  { min: 30, label: '30 min' },
  { min: 60, label: '1 hour' },
  { min: 120, label: '2 hours' },
  { min: 240, label: '4 hours' },
  { min: 480, label: '8 hours' },
  { min: 1440, label: '24 hours' },
]

export default function DemoClock({ dash, busy, onChange, onReset }) {
  const [step, setStep] = useState(60)
  const demo = dash?.demo
  const active = Boolean(demo?.active)

  return (
    <section className={`demo-clock${active ? ' is-active' : ''}`} role="status" aria-label="Demo controls">
      <div className="demo-clock-label">
        <strong>🕒 Demo</strong>
        <span className="small">
          {' '}· fictional patient, saved on this device
          {dash && (active ? (
            <> · demo time <strong>{formatTime(dash.now)}</strong> ({formatOffset(demo.offsetMin)} ahead of real time)</>
          ) : (
            <> · updated {formatTime(dash.now)}</>
          ))}
        </span>
      </div>
      <p className="demo-clock-hint small muted">
        Skip ahead after a dose to see heads-ups and learning without waiting.
      </p>
      <div className="demo-clock-buttons">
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
        <button className="btn-ghost" disabled={busy} onClick={onReset}>
          Reset demo
        </button>
      </div>
    </section>
  )
}

function formatOffset(min) {
  const d = Math.floor(min / 1440)
  const h = Math.floor((min % 1440) / 60)
  const m = min % 60
  return [d && `${d} d`, h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ') || '0 min'
}
