import { useState } from 'react'
import { formatTime } from '../format.js'

// Last-24 h pain chart: deep violet line = pain, dashed blue = your goal, light purple lines = doses,
// navy marks at the bottom = walks, dashed red = expected pain after the last dose, lavender = above goal
// (R5 `forecast` from the engine; can reach past now). Colours live in index.css (:root).
// Drawn in a 0–100 box stretched to fit; strokes stay crisp with non-scaling-stroke.

const H24 = 24 * 60 * 60 * 1000
const MAX_AHEAD = 6 * 60 * 60 * 1000 // show at most 6 h of forecast past now
const y = (score) => 92 - score * 8.4 // 0 → 92, 10 → 8
const TICK_H = 3 // hour labels every 3 h (every 6 h on phones, see .tick-minor in index.css)
const hourLabel = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric' })

// Clock-hour ticks between start and end (local time), skipping ones too close to "now".
function hourTicks(start, end, nowMs) {
  const first = new Date(start)
  first.setMinutes(0, 0, 0)
  first.setHours(Math.ceil((first.getHours() + (start > first.getTime() ? 1 : 0)) / TICK_H) * TICK_H)
  const ticks = []
  for (let t = first.getTime(), i = 0; t < end; t += TICK_H * 3600000, i++) {
    const nearNow = Math.abs(t - nowMs) < 2.5 * 3600000 // leave room for the "now" label
    if (!nearNow && t > start) ticks.push({ t, minor: new Date(t).getHours() % (TICK_H * 2) !== 0 })
  }
  return ticks
}

export default function PainChart({ now, chart, doses, walks, goal, prev, forecast = [] }) {
  const [hover, setHover] = useState(null)

  const nowMs = new Date(now).getTime()
  const start = nowMs - H24
  // If the forecast reaches past now, show the next 6 h too, so expected pain has room on the right.
  const forecastEnd = forecast.length ? new Date(forecast.at(-1).time).getTime() : nowMs
  const end = forecastEnd > nowMs ? nowMs + MAX_AHEAD : nowMs
  const x = (iso) => ((new Date(iso).getTime() - start) / (end - start)) * 100
  const ahead = end > nowMs
  const ticks = hourTicks(start, end, nowMs)

  const toLine = (pts) => pts.map((p) => `${x(p.time)},${y(p.score)}`).join(' ')
  const forecastLine = toLine(forecast)
  // After a change (e.g. physio added), keep the old forecast faintly so the move is visible.
  const oldForecast = prev?.forecast ?? []
  const oldForecastLine = prev && toLine(oldForecast) !== forecastLine ? toLine(oldForecast) : null

  const points = chart.filter((p) => new Date(p.time).getTime() >= start)
  const line = points.map((p) => `${x(p.time)},${y(p.score)}`).join(' ')

  // Highlight what's new since the previous dashboard (after a log).
  const oldTimes = new Set((prev?.chart ?? []).map((p) => p.time))
  const newPoints = prev ? points.filter((p) => !oldTimes.has(p.time)) : []
  const oldDoses = new Set(prev?.doses ?? [])

  // Hover: whichever line is closer to the pointer. Pain snaps to the nearest score you logged;
  // the expected-pain line is read anywhere along its curve (it's a forecast, not logged points).
  function onMove(e) {
    const box = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - box.left
    const py = e.clientY - box.top
    const dist = (pctX, pctY) => Math.hypot((pctX / 100) * box.width - px, (pctY / 100) * box.height - py)
    let best = null
    for (const p of points) {
      const d = dist(x(p.time), y(p.score))
      if (!best || d < best.d) best = { kind: 'pain', time: p.time, score: p.score, d }
    }
    const f = forecastAt(start + (px / box.width) * (end - start))
    if (f) {
      const d = dist(x(f.time), y(f.score))
      if (!best || d < best.d) best = { kind: 'forecast', ...f, d }
    }
    setHover(best)
  }

  // Expected pain at time t (straight lines between the forecast points), or null outside it.
  function forecastAt(t) {
    for (let i = 1; i < forecast.length; i++) {
      const a = forecast[i - 1], b = forecast[i]
      const ta = new Date(a.time).getTime(), tb = new Date(b.time).getTime()
      if (t >= ta && t <= tb && t <= end) {
        const k = tb > ta ? (t - ta) / (tb - ta) : 0
        return { time: new Date(t).toISOString(), score: a.score + k * (b.score - a.score) }
      }
    }
    return null
  }

  return (
    <div className="chart">
      <div
        className="chart-plot"
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`Pain over the last 24 hours. Latest ${points.at(-1)?.score ?? '—'} out of 10, goal ${goal}.`}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="chart-svg">
          {/* zone above your goal */}
          <rect x="0" y={y(10)} width="100" height={y(goal) - y(10)} className="c-zone" />
          {/* faint hour guide lines (match the hour labels under the chart) */}
          {ticks.map((k) => (
            <line key={k.t} x1={x(k.t)} x2={x(k.t)} y1="0" y2="100" className={`c-hour ${k.minor ? 'tick-minor' : ''}`} />
          ))}
          {/* doses */}
          {doses.map((d) => (
            <line
              key={d}
              x1={x(d)}
              x2={x(d)}
              y1="4"
              y2="96"
              className={`c-dose ${prev && !oldDoses.has(d) ? 'c-dose-new' : ''}`}
            />
          ))}
          {/* goal */}
          <line x1="0" x2="100" y1={y(goal)} y2={y(goal)} className="c-goal" />
          {/* pain */}
          <polyline points={line} className="c-pain" />
          {/* R5: expected pain after the last dose (old one faint, after a change) */}
          <clipPath id="chart-area"><rect x="0" y="0" width="100" height="100" /></clipPath>
          <g clipPath="url(#chart-area)">
            {oldForecastLine && <polyline points={oldForecastLine} className="c-forecast c-forecast-old" />}
            {forecast.length > 1 && <polyline points={forecastLine} className="c-forecast" />}
          </g>
          {/* now marker, when the chart reaches into the future */}
          {ahead && <line x1={x(now)} x2={x(now)} y1="0" y2="100" className="c-now" />}
          {/* walks */}
          {walks.map((w) => (
            <line key={w.time} x1={x(w.time)} x2={x(w.time)} y1="94" y2="100" className="c-walk" />
          ))}
          {/* hover crosshair */}
          {hover && <line x1={x(hover.time)} x2={x(hover.time)} y1="0" y2="100" className="c-cross" />}
        </svg>

        <span className="chart-goal-label" style={{ top: `${y(goal)}%` }}>
          goal {goal}
        </span>

        {newPoints.map((p) => (
          <span
            key={p.time}
            className="chart-new"
            style={{ left: `${x(p.time)}%`, top: `${y(p.score)}%` }}
            title={`New: ${p.score}/10 at ${formatTime(p.time)}`}
          />
        ))}

        {hover && (
          <>
            <span
              className={`chart-dot ${hover.kind === 'forecast' ? 'chart-dot-forecast' : ''}`}
              style={{ left: `${x(hover.time)}%`, top: `${y(hover.score)}%` }}
            />
            <div
              className={`chart-tip ${hover.kind === 'forecast' ? 'chart-tip-forecast' : ''}`}
              style={{ left: `${Math.min(Math.max(x(hover.time), 22), 78)}%` }}
            >
              {hover.kind === 'forecast' ? (
                <>Expected pain <strong>~{Math.round(hover.score)}/10</strong> around {formatTime(hover.time)}</>
              ) : (
                <>Your pain <strong>{hover.score}/10</strong> at {formatTime(hover.time)}</>
              )}
            </div>
          </>
        )}
      </div>

      {/* time axis: clock hours, plus "now" where it falls */}
      <div className="chart-axis muted" aria-hidden="true">
        {ticks.map((k) => (
          <span key={k.t} className={`axis-tick ${k.minor ? 'tick-minor' : ''}`} style={{ left: `${x(k.t)}%` }}>
            {hourLabel(k.t)}
          </span>
        ))}
        <span className="axis-tick axis-now" style={{ left: `${x(now)}%` }}>now</span>
      </div>
      {ahead ? (
        <p className="chart-forecast-note muted small">
          Dashed red line after “now” = expected pain after your last dose (a forecast, not a measurement).
        </p>
      ) : (
        forecast.length > 1 && (
          <p className="chart-forecast-note muted small">
            Your last dose has worn off, so there’s no forecast ahead right now. Log a dose to see your expected pain
            for the next few hours.
          </p>
        )
      )}
      <ChartGuide goal={goal} />
    </div>
  )
}

// Legend swatches reuse the chart's own classes, so colours always match the chart.
const LEGEND = [
  { swatch: <polyline points="0,8 7,3 14,6 24,2" className="c-pain" />, label: 'Your pain', text: 'Each point is a pain score you logged (0 at the bottom, 10 at the top).' },
  { swatch: <line x1="0" x2="24" y1="5" y2="5" className="c-goal" />, label: 'Your comfort goal', text: 'The pain level you aim to stay at or below.', goal: true },
  { swatch: <rect x="0.5" y="0.5" width="23" height="9" className="c-zone legend-zone" />, label: 'Shaded area', text: 'Pain above your goal. Time spent here is time pain is not under control.' },
  { swatch: <line x1="12" x2="12" y1="0" y2="10" className="c-dose" />, label: 'Doses', text: 'When you took your as-needed medication.' },
  { swatch: <polyline points="0,3 8,8 16,8 24,2" className="c-forecast" />, label: 'Expected pain', text: 'What PainTracker expects after your last dose. A forecast, not a measurement.' },
  { swatch: <line x1="12" x2="12" y1="4" y2="10" className="c-walk" />, label: 'Walks', text: 'Short marks along the bottom show when you walked.' },
]

function ChartGuide({ goal }) {
  return (
    <details className="chart-guide">
      <summary>How to read this chart</summary>
      <ul className="chart-legend">
        {LEGEND.map((item) => (
          <li key={item.label}>
            <svg viewBox="0 0 24 10" className="legend-swatch" aria-hidden="true">{item.swatch}</svg>
            <span>
              <strong>{item.label}</strong>
              {item.goal ? ` (${goal}/10)` : ''}: {item.text}
            </span>
          </li>
        ))}
      </ul>
      <p className="small">
        <strong>Reading it:</strong> the chart covers the last 24 hours, oldest on the left. After a dose, pain usually
        drops below the goal line, then climbs back up as the dose wears off. That gap between a dose and pain
        rising above the goal is your <em>relief time</em>, which PainTracker learns to predict. Touch or hover over
        either line to see its score and time; the label says whether it's your pain or expected pain.
      </p>
    </details>
  )
}
