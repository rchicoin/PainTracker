// The PainTracker engine: what the n8n workflows used to do, now running in the browser.
// Saving data, prescription rules, prediction, patterns, learning and replies all happen here;
// React components only display results and collect input (they call this through src/api.js).
//
// The rules/prediction/learning code itself is the same code n8n ran, copied in by
// scripts/build-engine.js into ./generated.js. This file is the "workflow glue" that n8n's nodes did:
// validate the request -> save the row -> check rules & predict -> learn -> build the reply.
//
// Storage: this browser's localStorage. Every visitor gets their own copy of the fictional demo patient.
// Never stores coordinates (walks are only { km, minutes }).

import { SEED, WEIGHTS, checkRulesAndPredict, clock, learnFromPain, localIso } from './generated.js'

export const PATIENT_ID = 'P001'
const STORAGE_KEY = 'paintracker-demo'
const DATA_VERSION = 2 // bump when the seed or table shape changes, so old browsers get fresh data (2: acetaminophen)
const STALE_AFTER_DAYS = 7 // demo data untouched this long is replaced with a fresh copy
const H = 3600000
const SAFETY = "Feeling very drowsy or confused? Don't take more. Call 811 or your care team."
const TIME_FIELDS = { pain_log: ['time'], doses: ['time'], meals: ['time'], walks: ['time'], schedule: ['start', 'end'] }

// ---------- storage (localStorage, with an in-memory fallback, e.g. private browsing) ----------

let memory = null

function load() {
  if (memory) return memory
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (saved?.version === DATA_VERSION && Date.now() - saved.touchedAt < STALE_AFTER_DAYS * 24 * H) memory = saved
  } catch {
    // unreadable or blocked storage: start fresh
  }
  if (!memory) save(freshDemo())
  return memory
}

function save(db) {
  db.touchedAt = Date.now()
  memory = db
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
  } catch {
    // storage full or blocked: keep working in memory for this visit
  }
}

// The demo patient's history, moved so it ends "just now" on the visitor's own clock.
// Times keep their wall-clock hour (an 8 PM dose stays an 8 PM dose in any time zone), so the
// time-of-day patterns still make sense. Entries that would land in the future are dropped.
function freshDemo() {
  const tables = structuredClone(SEED)
  const lastLog = tables.pain_log.map((r) => r.time).sort().at(-1) // e.g. "2026-11-15T11:56:00-07:00"
  const now = Date.now()
  const today = localIso(new Date(now)) // today's date and UTC offset in the engine's time zone
  const target = new Date(`${today.slice(0, 10)}T${lastLog.slice(11, 19)}${today.slice(19)}`)
  const shift = target.getTime() - new Date(lastLog).getTime()
  const move = (t) => (t ? localIso(new Date(new Date(t).getTime() + shift)) : t)

  for (const [table, fields] of Object.entries(TIME_FIELDS)) {
    for (const row of tables[table]) for (const f of fields) row[f] = move(row[f])
    if (table !== 'schedule') tables[table] = tables[table].filter((r) => new Date(r.time).getTime() <= now)
  }
  tables.patient_model = tables.patient_model.map((m) => ({ ...m, lastUpdated: localIso(new Date(now)) }))
  tables.predictions = []
  return { version: DATA_VERSION, demoOffsetMin: 0, tables }
}

/** Start over with the demo patient (clears everything this browser logged). */
export function resetDemo() {
  memory = null
  save(freshDemo())
}

// ---------- weather (Open-Meteo, no key; if it fails, weather simply counts as average) ----------

let weatherCache = null
async function getWeather() {
  if (weatherCache && Date.now() - weatherCache.at < 30 * 60000) return weatherCache.data
  try {
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=49.26&longitude=-123.25' +
      '&hourly=pressure_msl,temperature_2m,precipitation&current=temperature_2m,pressure_msl,precipitation' +
      '&past_days=2&forecast_days=2&timezone=GMT'
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) })
    if (!res.ok) throw new Error(String(res.status))
    weatherCache = { at: Date.now(), data: await res.json() }
  } catch {
    weatherCache = { at: Date.now() - 25 * 60000, data: null } // try again in ~5 min
  }
  return weatherCache.data
}

// ---------- shared steps ----------

function nowMs(db) {
  return Date.now() + (Number(db.demoOffsetMin) || 0) * 60000
}

function compute(db, now, weatherApi, schedule = db.tables.schedule) {
  const t = db.tables
  return checkRulesAndPredict({
    patientId: PATIENT_ID, now: localIso(new Date(now)), weights: WEIGHTS,
    prescription: t.prescription, doses: t.doses, pain: t.pain_log, meals: t.meals, walks: t.walks,
    schedule, patientModel: t.patient_model, weatherApi,
  })
}

const isNum = (x) => x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x))

// ---------- GET /dashboard ----------

export async function getDashboard() {
  const db = load()
  const now = nowMs(db)
  const result = compute(db, now, await getWeather())
  if (db.demoOffsetMin) result.demo = { active: true, offsetMin: db.demoOffsetMin }
  result.patient.askName = !db.nameAsked // new visitors are asked for their first name (once)
  delete result.prediction // internal (features for learning), not part of the dashboard contract
  return result
}

// ---------- POST /log: { type: pain|dose|meal|walk|physio, ... } ----------

function checkLog(body, now) {
  const types = ['pain', 'dose', 'meal', 'walk', 'physio']
  if (!types.includes(body.type)) return 'type must be one of: pain, dose, meal, walk, physio'
  if (body.type === 'pain' && !(isNum(body.score) && Number.isInteger(Number(body.score)) && body.score >= 0 && body.score <= 10))
    return 'Pain must be a whole number from 0 to 10'
  if (body.type === 'walk' && !(isNum(body.minutes) && body.minutes > 0 && body.minutes <= 600))
    return 'Walk minutes must be a number from 1 to 600'
  if (body.type === 'walk' && body.km != null && !(isNum(body.km) && body.km >= 0 && body.km < 100))
    return 'Walk distance must be a number of km'
  if (body.type === 'physio') {
    const at = new Date(body.at)
    if (!body.at || isNaN(at)) return 'Physio time must be a date and time'
    const ahead = (at.getTime() - now) / H
    if (ahead < -2 || ahead > 7 * 24) return 'Physio time must be between 2 hours ago and 7 days ahead'
  }
  return null
}

export async function logEntry(body) {
  const db = load()
  const now = nowMs(db)
  const error = checkLog(body, now)
  if (error) throw new Error(error)

  const t = db.tables
  const time = localIso(new Date(now))
  const rx = t.prescription.find((r) => r.patientId === PATIENT_ID)
  const weatherApi = await getWeather()

  // save the row
  let saved = null
  if (body.type === 'pain') {
    const w = weatherApi?.current || {}
    t.pain_log.push({ patientId: PATIENT_ID, time, score: Number(body.score), note: String(body.note || '').slice(0, 200),
      pressureHpa: w.pressure_msl ?? null, tempC: w.temperature_2m ?? null, precipMm: w.precipitation ?? null })
  } else if (body.type === 'dose') {
    // the amount always comes from the prescription, never from the app
    saved = { patientId: PATIENT_ID, time, mg: Number(rx.doseMg), drug: rx.drug, kind: 'as-needed' }
    t.doses.push(saved)
  } else if (body.type === 'meal') {
    t.meals.push({ patientId: PATIENT_ID, time, meal: String(body.meal || 'meal').slice(0, 40) })
  } else if (body.type === 'walk') {
    t.walks.push({ patientId: PATIENT_ID, time, km: isNum(body.km) ? Math.round(Number(body.km) * 100) / 100 : null,
      minutes: Math.round(Number(body.minutes)), source: body.source === 'auto' ? 'auto' : 'manual' })
  } else {
    const start = new Date(body.at)
    t.schedule.push({ patientId: PATIENT_ID, start: localIso(start), end: localIso(new Date(start.getTime() + 45 * 60000)), title: 'Physio' })
  }

  // check rules & predict with the new row
  const s = compute(db, now, weatherApi)

  // learn: pain above goal tells us when the last dose's relief ended
  let learned = { learn: false }
  if (body.type === 'pain') {
    learned = learnFromPain({
      patientId: PATIENT_ID, painTime: time, painScore: body.score, weights: WEIGHTS,
      prescription: t.prescription, doses: t.doses, pain: t.pain_log, meals: t.meals, walks: t.walks,
      schedule: t.schedule, patientModel: t.patient_model, predictions: t.predictions, weatherApi,
    })
    if (learned.learn) {
      t.patient_model = [learned.modelRow]
      t.predictions.push(learned.predictionRow)
    }
  }
  save(db)

  return { ok: true, ...buildReply(body, time, s, learned, db, now, weatherApi, saved), status: s.status,
    learned: learned.learn ? learned.summary : null }
}

function buildReply(body, time, s, L, db, now, weatherApi, saved) {
  const next = s.doseAllowedNow ? 'A dose is allowed now.' : `Your next dose is allowed at ${clock(new Date(s.nextDoseAt))}.`
  let message, warning = null

  if (body.type === 'pain') {
    message = `Logged pain ${body.score}/10. ${next}`
    if (L.learn) {
      message += ` PainTracker learned from your last dose: relief lasted ${L.summary.actualHours.toFixed(1)} h` +
        ` (predicted ${L.summary.predictedHours.toFixed(1)} h).`
    }
    if (Number(body.score) >= 9) warning = 'If pain is severe, new, or comes with other symptoms, contact your care team or call 811.'
  } else if (body.type === 'dose') {
    // check the dose just saved against every other as-needed dose up to now
    // (only the saved row is skipped, so two doses logged back to back are still caught)
    const t = new Date(time).getTime()
    const before = db.tables.doses.filter((d) => d !== saved && (!d.kind || d.kind === 'as-needed'))
      .map((d) => new Date(d.time).getTime()).filter((x) => x <= t).sort((a, b) => a - b)
    const last = before.at(-1) ?? null
    const tooEarly = last !== null && t - last < s.patient.minIntervalH * H
    const overMax = s.mgUsed24h > s.mgMax24h
    message = `Dose logged (${s.patient.doseMg} mg). ` +
      (s.painLikelyBackAt ? `Pain likely back around ${clock(new Date(s.painLikelyBackAt))}. ` : '') + next
    if (tooEarly || overMax) {
      warning = (tooEarly ? `This dose was earlier than your prescription allows (every ${s.patient.minIntervalH} h). ` : '') +
        (overMax ? `You are over your 24 h maximum (${s.mgMax24h} mg). ` : '') + SAFETY
    }
  } else if (body.type === 'physio') {
    // say how the prediction moved: predict again without this appointment
    const at = new Date(body.at)
    const without = db.tables.schedule.filter((r) => !(/physio/i.test(r.title || '') && Math.abs(new Date(r.start) - at) < 1000))
    const was = compute(db, now, weatherApi, without).painLikelyBackAt
    const day = (d) => d.toLocaleDateString('en-CA')
    const today = new Date(now)
    const when = (day(at) === day(today) ? '' : day(at) === day(new Date(now + 24 * H)) ? 'tomorrow '
      : at.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ' ') + clock(at)
    const is = s.painLikelyBackAt
    message = `Physio ${when} saved. `
    if (is && was && is !== was) message += `Pain likely back around ${clock(new Date(is))} (was ${clock(new Date(was))}).`
    else if (is) message += `Your current prediction stays at ${clock(new Date(is))} (physio counts when it is within 2 h after a dose).`
    else message += 'It will be used for your next dose.'
  } else if (body.type === 'meal') {
    message = `Meal logged. ${next}`
  } else {
    const km = isNum(body.km) ? `${Number(body.km).toFixed(1)} km, ` : ''
    message = `Walk logged (${km}${Math.round(body.minutes)} min). ${next}`
  }
  return { message, warning }
}

// ---------- POST /prescription: { drug, doseMg, minIntervalH, maxMg24h, goal } ----------

export async function savePrescription(b) {
  const num = (x) => (x === null || x === undefined || x === '' ? NaN : Number(x))
  const drug = String(b.drug ?? '').trim()
  const doseMg = num(b.doseMg), minIntervalH = num(b.minIntervalH), maxMg24h = num(b.maxMg24h), goal = num(b.goal)
  let error = null
  if (drug.length < 1 || drug.length > 40) error = 'Medication name must be 1 to 40 characters'
  else if (!(doseMg > 0 && doseMg <= 1000)) error = 'Dose must be more than 0 mg (up to 1000 mg)'
  else if (!(minIntervalH >= 1 && minIntervalH <= 24)) error = 'Hours between doses must be from 1 to 24'
  else if (!(maxMg24h >= doseMg && maxMg24h <= 10000)) error = `Daily maximum must be at least one dose (${doseMg} mg)`
  else if (!(Number.isInteger(goal) && goal >= 0 && goal <= 10)) error = 'Pain goal must be a whole number from 0 to 10'
  if (error) throw new Error(error)

  const db = load()
  const old = db.tables.prescription.find((r) => r.patientId === PATIENT_ID)
  const row = { ...old, drug, doseMg, minIntervalH, maxMg24h, goal }
  db.tables.prescription = [row]
  save(db)
  return { ok: true, message: 'Saved. PainTracker will use these limits from now on.',
    patient: { name: row.name, goal, drug, doseMg, minIntervalH, maxMg24h } }
}

// ---------- your name (optional; replaces "Sam" in the greeting, saved only on this device) ----------

export async function saveName(raw) {
  const name = String(raw ?? '').trim().replace(/\s+/g, ' ')
  if (name.length < 1 || name.length > 30) throw new Error('Name must be 1 to 30 characters')
  const db = load()
  const rx = db.tables.prescription.find((r) => r.patientId === PATIENT_ID)
  db.tables.prescription = [{ ...rx, name }]
  db.nameAsked = true
  save(db)
  return { ok: true, message: `Nice to meet you, ${name.split(' ')[0]}! Your name is saved on this device only.`, warning: null }
}

/** Visitor chose not to give a name: keep the demo name and stop asking. */
export async function skipName() {
  const db = load()
  db.nameAsked = true
  save(db)
  return { ok: true }
}

// ---------- POST /demo-clock: { advanceMinutes } or { reset: true } (demo only, always labelled) ----------

export async function setDemoClock(change) {
  const adv = Number(change.advanceMinutes)
  if (change.reset !== true && !(Number.isInteger(adv) && adv >= 1 && adv <= 1440)) {
    throw new Error('Send { advanceMinutes: 1 to 1440 } or { reset: true }')
  }
  const db = load()
  db.demoOffsetMin = change.reset ? 0 : Math.min(7 * 24 * 60, (Number(db.demoOffsetMin) || 0) + adv)
  save(db)
  return { ok: true, now: localIso(new Date(nowMs(db))), offsetMin: db.demoOffsetMin }
}
