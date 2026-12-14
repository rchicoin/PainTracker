// The app's only door to the engine (src/engine/), which does what the n8n workflows used to do.
// Components never make decisions themselves; they call these and display the result.
// Same functions and reply shapes as the original n8n API (docs/API.md).

import * as engine from './engine/index.js'

export const PATIENT_ID = engine.PATIENT_ID

// Turns unexpected crashes into a friendly message; validation errors already read well.
async function run(call) {
  try {
    return await call()
  } catch (err) {
    console.error(err)
    throw new Error(err?.message || 'Something went wrong')
  }
}

// Was POST /log. `entry` is one of the bodies in docs/API.md, without patientId.
export const logEntry = (entry) => run(() => engine.logEntry(entry))

// Was POST /prescription (R4). Throws with a clear message if a value is out of range.
export const savePrescription = (rx) => run(() => engine.savePrescription(rx))

// Optional first name for the greeting (saved only on this device).
export const saveName = (name) => run(() => engine.saveName(name))
export const skipName = () => run(() => engine.skipName())

// Was POST /demo-clock (R3): { advanceMinutes } or { reset: true }. The app always shows "Demo time".
export const setDemoClock = (change) => run(() => engine.setDemoClock(change))

// Was GET /dashboard.
export const getDashboard = () => run(() => engine.getDashboard())

// Start over with a fresh copy of the demo patient (clears this browser's entries).
export const resetDemo = () => run(async () => engine.resetDemo())
