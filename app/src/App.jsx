import { useCallback, useEffect, useRef, useState } from 'react'
import { getDashboard, logEntry, resetDemo, saveName, savePrescription, setDemoClock, skipName } from './api.js'
import DemoClock from './components/DemoClock.jsx'
import MedicationCard from './components/MedicationCard.jsx'
import MyStatus from './components/MyStatus.jsx'
import PainForm from './components/PainForm.jsx'
import QuickActions from './components/QuickActions.jsx'
import Reply from './components/Reply.jsx'
import WalkTracker from './components/WalkTracker.jsx'
import { useWalkTracker } from './useWalkTracker.js'

export default function App() {
  const [dash, setDash] = useState(null)
  const [dashError, setDashError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [reply, setReply] = useState(null)
  const [error, setError] = useState(null)
  const [prev, setPrev] = useState(null) // dashboard before the last log, for highlighting changes
  const prevTimer = useRef(null)
  const statusRef = useRef(null)

  async function loadDashboard() {
    try {
      const fresh = await getDashboard()
      setDash(fresh)
      setDashError(null)
      return fresh
    } catch (err) {
      setDashError(err.message)
      return null
    }
  }

  useEffect(() => {
    getDashboard()
      .then(setDash)
      .catch((err) => setDashError(err.message))
  }, [])

  // Send any entry to the engine, show its reply, then refresh the dashboard and
  // highlight what changed for 20 s. `onDone` lets a form reset itself.
  const handleLog = (entry, onDone) => send(() => logEntry(entry), onDone)
  // R4: save the prescription; the engine uses the new limits from the next check on.
  const handlePrescription = (rx, onDone) => send(() => savePrescription(rx), onDone)
  const handleName = (name, onDone) => send(() => saveName(name), onDone)
  // "Skip" on the first-visit name question: keep the demo name, no pop-up message.
  async function handleSkipName() {
    try {
      await skipName()
      await loadDashboard()
    } catch (err) {
      setError(err.message)
    }
  }
  // "Edit" next to the medication line: open the My medication form (it scrolls itself into view).
  const [medEditRequest, setMedEditRequest] = useState(0)

  async function send(call, onDone) {
    const before = dash
    setBusy(true)
    setError(null)
    try {
      setReply(await call())
      onDone?.()
      await refreshAndHighlight(before)
    } catch (err) {
      setReply(null)
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  // R3: move the demo clock, then refresh so "now", the chart and the prediction follow.
  async function handleDemoClock(change) {
    const before = dash
    setBusy(true)
    setError(null)
    try {
      await setDemoClock(change)
      await refreshAndHighlight(before)
    } catch (err) {
      setReply(null)
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  // Start over with a fresh copy of the demo patient (this browser's entries are cleared).
  async function handleResetDemo() {
    if (!window.confirm('Start over with a fresh demo patient? Everything you logged on this device will be cleared.')) return
    setBusy(true)
    try {
      await resetDemo()
      clearTimeout(prevTimer.current)
      setPrev(null)
      setReply({ ok: true, message: 'Demo reset. You have a fresh copy of the demo patient.', warning: null })
      setError(null)
      await loadDashboard()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function refreshAndHighlight(before) {
    const fresh = await loadDashboard()
    if (fresh && before) {
      setPrev(before)
      clearTimeout(prevTimer.current)
      prevTimer.current = setTimeout(() => setPrev(null), 20000)
    }
  }

  const showChanges = useCallback(() => {
    statusRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  const closeReply = useCallback(() => {
    setReply(null)
    setError(null)
  }, [])

  // A6: when a GPS walk finishes, send only distance and minutes.
  const walkTracker = useWalkTracker(({ km, minutes }) =>
    handleLog({ type: 'walk', km, minutes, source: 'auto' }),
  )

  return (
    <>
      <div className="banner">DEMO · synthetic data · NOT MEDICAL ADVICE</div>

      <div className="app">
        <header className="header">
          <h1 className="brand">
            <img src="/favicon.svg" alt="" className="brand-logo" width="32" height="32" />
            PainTracker
          </h1>
        </header>

        <DemoClock dash={dash} busy={busy} onChange={handleDemoClock} onReset={handleResetDemo} />

        <main>
          {dashError && (
            <div className="reply reply-error" role="alert">
              Couldn't load your dashboard: {dashError}.{' '}
              <button className="link-btn" onClick={loadDashboard}>Try again</button>
            </div>
          )}
          {!dash && !dashError && <div className="card muted">Loading your dashboard…</div>}
          <div ref={statusRef} className="scroll-anchor">{dash && (
            <MyStatus data={dash} prev={prev} busy={busy} onSaveName={handleName} onSkipName={handleSkipName}
              onEditMedication={() => setMedEditRequest((n) => n + 1)} />
          )}</div>

          {/* Two even columns on wider screens (one column on phones); both end at the same line. */}
          <div className="two-col-wide">
            <div className="col">
              <PainForm onLog={handleLog} busy={busy} />
              {dash && <MedicationCard patient={dash.patient} busy={busy} onSave={handlePrescription} editRequest={medEditRequest} />}
            </div>
            <div className="col">
              <QuickActions onLog={handleLog} busy={busy} dash={dash} />
              <WalkTracker tracker={walkTracker} />
            </div>
          </div>

          <p className="safety">
            Feeling very drowsy or confused? <strong>Don't take more.</strong> Call 811 or your care team.
          </p>
        </main>
      </div>

      <Reply reply={reply} error={error} onClose={closeReply} onShow={prev ? showChanges : null} />
    </>
  )
}
