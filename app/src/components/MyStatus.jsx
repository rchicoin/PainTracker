import { useState } from 'react'
import { formatHours, formatTime } from '../format.js'
import PainChart from './PainChart.jsx'
import WhyCard from './WhyCard.jsx'

// The main patient card: status pill, number tiles, 24 h chart,
// "What we've noticed" and "Heads-ups" side by side.
// `prev` is the dashboard before the latest log (or null). Anything that changed
// since then is highlighted, so updates are easy to see in the demo.
export default function MyStatus({ data, prev, busy, onSaveName, onSkipName, onEditMedication }) {
  const { patient } = data
  const [nameDraft, setNameDraft] = useState(null) // null = not editing (unless asking on a first visit)
  const firstVisit = Boolean(patient.askName) // ask before showing "Hi, Sam" (until saved or skipped)
  const draft = nameDraft ?? ''
  const canDose = data.doseAllowedNow
  const before = prev ? tileMap(prev) : null

  const pill = canDose
    ? { cls: 'pill-good', text: '✓ Dose allowed now' }
    : data.maxReached
      ? { cls: 'pill-wait', text: `Daily max reached · next ${formatTime(data.nextDoseAt)}` }
      : { cls: 'pill-wait', text: `⏱ Next dose ${formatTime(data.nextDoseAt)}` }

  return (
    <section className={`card status-card ${canDose ? 'edge-good' : 'edge-wait'}`}>
      <div className="card-head">
        <div>
          {nameDraft === null && !firstVisit ? (
            <h2 className="card-title">
              Hi, {patient.name.split(' ')[0]}{' '}
              <button className="name-edit" disabled={busy} onClick={() => setNameDraft('')}
                aria-label="Change the name in the greeting" title="Change your name">
                ✎
              </button>
            </h2>
          ) : (
            <form
              className="name-form"
              onSubmit={(e) => {
                e.preventDefault()
                onSaveName(draft, () => setNameDraft(null))
              }}
            >
              {firstVisit && <label htmlFor="first-name" className="name-question">Hi! What’s your first name?</label>}
              <input
                id="first-name"
                className="text-input name-input"
                autoFocus={!firstVisit /* don't pop the phone keyboard on page load */}
                maxLength={30}
                placeholder="Your first name"
                aria-label="Your first name"
                value={draft}
                onChange={(e) => setNameDraft(e.target.value)}
                required
              />
              <button type="submit" className="btn-small" disabled={busy}>Save</button>
              {firstVisit ? (
                <button type="button" className="btn-ghost" disabled={busy}
                  onClick={() => { setNameDraft(null); onSkipName() }}>Skip</button>
              ) : (
                <button type="button" className="btn-ghost" onClick={() => setNameDraft(null)}>Cancel</button>
              )}
            </form>
          )}
          <p className="card-sub muted">
            {patient.drug} · {patient.doseMg} mg every {patient.minIntervalH} h as needed · max{' '}
            {patient.maxMg24h} mg/24 h ·{' '}
            <button className="link-btn" disabled={busy} onClick={onEditMedication}>Edit</button>
          </p>
        </div>
        <span className={`pill ${pill.cls}`}>{pill.text}</span>
      </div>

      <div className="tiles">
        {tiles(data).map(({ key, ...tile }) => {
          const was = before?.[key]
          const changed = before && was !== undefined && was !== tile.value
          return <Tile key={key + (changed ? '-changed' : '')} {...tile} was={changed ? was : null} />
        })}
      </div>

      <WhyCard why={data.why} before={prev?.why} />

      <PainChart
        now={data.now}
        chart={data.chart}
        doses={data.doses}
        walks={data.walks}
        goal={patient.goal}
        prev={prev}
        forecast={data.forecast}
      />

      <div className="two-col">
        <div>
          <h3 className="section-label">What we've noticed</h3>
          {data.patterns.length ? (
            <List items={data.patterns} before={prev?.patterns} />
          ) : (
            <p className="muted">Keep logging. Patterns show up after a few days.</p>
          )}
        </div>
        <div>
          <h3 className="section-label">Heads-ups</h3>
          {data.headsUps.length ? (
            <List items={data.headsUps} before={prev?.headsUps} className="list-heads" />
          ) : (
            <p className="muted">No heads-ups right now.</p>
          )}
        </div>
      </div>
    </section>
  )
}

// The number tiles: a title (what it is), the value (the answer), and a short detail.
// Values are plain strings so before/after can be compared.
function tiles(d) {
  const backPassed = d.painLikelyBackAt && new Date(d.painLikelyBackAt) <= new Date(d.now)
  const left = Math.max(0, d.mgMax24h - d.mgUsed24h)
  return [
    {
      key: 'pain',
      title: 'Last pain log',
      value: d.painNow ? `${d.painNow.score}/10` : '—',
      detail: null,
    },
    {
      key: 'next',
      title: 'Next dose',
      value: d.doseAllowedNow ? 'Allowed now' : formatTime(d.nextDoseAt),
      detail: d.doseAllowedNow ? null : 'earliest your prescription allows',
    },
    {
      key: 'back',
      title: 'Pain likely back',
      value: !d.painLikelyBackAt ? '—' : backPassed ? 'Already back' : formatTime(d.painLikelyBackAt),
      detail: !d.painLikelyBackAt ? 'after your next dose' : backPassed ? null : 'predicted, after your last dose',
    },
    {
      key: 'mg',
      title: 'Last 24 hours',
      value: `${d.mgUsed24h} of ${d.mgMax24h} mg`,
      detail: left ? `${left} mg left in your daily max` : 'daily max reached',
    },
    { key: 'relief', title: 'Your approx. relief per dose', value: formatHours(d.reliefHours), detail: null },
  ]
}

function tileMap(d) {
  return Object.fromEntries(tiles(d).map((t) => [t.key, t.value]))
}

function Tile({ title, value, detail, was }) {
  return (
    <div className={`tile ${was ? 'tile-changed' : ''}`}>
      <div className="tile-title">{title}</div>
      <div className="tile-value">{value}</div>
      {detail && <div className="tile-label">{detail}</div>}
      {was && <div className="tile-was">was {was}</div>}
    </div>
  )
}

function List({ items, before, className = '' }) {
  return (
    <ul className={`list ${className}`}>
      {items.map((text) => (
        <li key={text} className={before && !before.includes(text) ? 'is-new' : ''}>
          {text}
        </li>
      ))}
    </ul>
  )
}
