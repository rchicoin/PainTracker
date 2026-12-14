# PainTracker
**Pain is personal, so your pain plan should be too.**

PainTracker is a patient web app that learns your personal pain pattern. It shows you when your pain relief is likely to wear off and why, so your pain care can be more precise and personal, always within your prescribed dosing limits. Built with React + Vite and a personalized ML model. Originally built on n8n workflows for a hackathon, later ported to run serverless in the browser.

> ⚠️ **Hackathon demo. Synthetic data only. Not medical advice.** All patients and their histories are fictional. The live demo uses a familiar medication, "Acetaminophen (demo)" (500 mg, at least 4 h apart, max 3,000 mg in 24 h), with synthetic data; the original dataset uses fictional drugs ("Baselinol", "DemoRelief"). Built for the **UBC LOOP × n8n Buildathon** (Nov 14–15, 2026), n8n track. The submitted n8n version is preserved at the [`hackathon-submission`](../../tree/hackathon-submission) tag.

**Live app:** https://pain-tracker-rosy.vercel.app (installable on your phone: *Add to Home Screen*). No sign-up: each visitor gets their own copy of a fictional demo patient, saved in their browser, with a **Reset demo** button to start over.

| Your dashboard | Why this prediction | Log in a tap | Live updates |
|---|---|---|---|
| <img src="docs/screenshots/dashboard-v2.png" width="200" alt="Dashboard: next dose, pain likely back, mg used of the daily max, and what causes pain to come back"> | <img src="docs/screenshots/why-card-v2.png" width="200" alt="Why card: weather 24 min sooner, time of day 10 min later, no walk 7 min later; chart with the hour axis and the red forecast after now"> | <img src="docs/screenshots/logging-v2.png" width="200" alt="Pain slider, quick log buttons, auto walk tracking"> | <img src="docs/screenshots/live-update-v2.png" width="200" alt="After logging pain 8, the changed tiles are highlighted with their old values and PainTracker reports what it learned from the last dose"> |

---

## The problem

Pain is individual and changes hour to hour. Prescriptions for “as needed” (PRN) pain medication follow fixed rules, like “every 4 hours, up to X mg a day.” Those rules are essential for preventing overdose, but they only set the minimum time between doses. If a dose’s relief lasts longer than that interval, patients are left guessing when to take the next one. Sometimes they take it too soon, while the last dose is still working, which means more medication than they need. Other times they wait too long and the pain becomes significant which impacts their daily functioning. Pain control is subjective and hard to judge in the moment, and it changes with activity, weather, missed meals and time of day. Prescribers see the big picture, but with so many factors acting at once, some of their combined effects are hard for anyone to spot in a short appointment. PainTracker’s logging brings those hidden patterns to light, so patients and prescribers can see what is actually driving pain.

## What PainTracker does

- 📝 **Quick logging:** pain score (0–10), "Took my dose" (with a confirm step), meals, walks, and physio appointments
- 🚶 **Automatic walk tracking:** while the app and if the patient provides permission, walks are detected on the phone and logged as distance + minutes
- ⏱ **Prescription-aware status:** when your next dose is allowed, mg used of your 24 h maximum, and a clear "Daily max reached" state
- 💊 **My medication:** enter your prescription from the label (dose, hours between doses, daily max, pain goal); it's validated and the new limits apply right away
- 🔮 **Personal prediction:** "Your pain is likely back around 3:00 PM", with a dashed **forecast line** on the chart showing expected pain after your last dose
- 🩺 **Plan around physio:** add an appointment and the prediction updates right away
- ❓ **Why this prediction:** shows what moved it, e.g. *Evening: 48 min sooner · Your personal pattern: 14 min later*
- 💡 **Your patterns:** e.g. "Walks over 1 km raise your pain about 2 points within 2 hours"
- 🔔 **Heads-ups in the app:** pain likely back soon, daily max reached, physio coming up
- 📈 **Live updates:** after every log, the dashboard refreshes and highlights what changed (new chart point, updated prediction, new heads-ups)
- 🧠 **Learns from you:** when you log pain above your goal after a dose, it compares the real relief time with its prediction and adjusts your personal offset, e.g. "PainTracker learned from your last dose: relief lasted 3.0 h (predicted 2.8 h)."
- 🕒 **Demo panel (for demos only):** skip ahead 30 min to 24 h to see heads-ups and learning without waiting (always labelled "demo time" while ahead), go back to real time, or **Reset demo** to start over

PainTracker **never suggests anything outside your prescription**. Predictions only change *when* you get a heads-up. The dose interval and 24 h maximum are checked on every dose, and warns if a dose is too early.

## How it works

```
React components ──► app/src/api.js ──► app/src/engine/ ──► rules · patterns · prediction · learning
  (display + input)                       (plain JS, runs          │
        ▲                                   in the browser)         ▼
        └──────────── reply + dashboard JSON ◄──────── localStorage (this browser only)
```

- **App (`app/`):** React + Vite, installable as a PWA, deployed on Vercel as a static site (no server, no database, no running costs). React components only display data and collect input; all calls go through `app/src/api.js`.
- **Engine (`app/src/engine/`):** all the logic, in plain JavaScript with no React. It does what the n8n workflows did, step by step:
  - **Dashboard**: prescription rules (interval, 24 h max), patterns, the model's prediction, the forecast line, the "why" factors and upcoming physio
  - **Log**: validates and saves pain, dose, meal, walk and physio entries; adds current weather (Open-Meteo); re-checks the rules and replies with a message and any warning; **learns** from each completed dose
  - **Prescription**: validates and saves the patient's medication limits
  - **Demo clock**: shifts "now" for demos (always labelled in the app)
  - Storage: the same tables as before (`prescription`, `doses`, `pain_log`, `meals`, `walks`, `schedule`, `patient_model`, `predictions`), kept in the browser's localStorage. The demo patient's 3-week history is shifted so it ends "now" on the visitor's own clock.
- **One source of truth:** the rules, prediction and learning code lives in `ml/predict.js` and `n8n/code/*.js`, the same files the n8n Code nodes ran. `npm run engine` (in `app/`) copies them, plus `ml/weights.json` and the demo patient, into `app/src/engine/generated.js`.
- **Model (`ml/`):** a personalized linear regression (Ridge, scikit-learn) that predicts *hours until pain rises above your goal after a dose*. A per-patient offset is updated after every dose (`offset = 0.7 × offset + 0.3 × error`), so predictions adapt to each patient. Details: [`docs/MODEL.md`](docs/MODEL.md).
- **n8n (`n8n/`):** the original hackathon workflows (exported JSON, built by `n8n/build.js`). They still work if imported into n8n; the live app no longer needs them.
- **Data (`data/`):** synthetic dataset generator (30 fictional patients × 21 days).

## Privacy & safety by design

- Location is used **only while the app is open**, with permission.
- Walk distance is calculated **on the phone**. Only `{ km, minutes }` is saved; coordinates are never sent or stored.
- All entries stay in your own browser. Nothing you log is sent anywhere (the only network call is a weather lookup for Vancouver).
- Every screen shows: *"Feeling very drowsy or confused? Don't take more. Call 811 or your care team."* and *"Demo with synthetic data. Not medical advice."*
- Dose limits always come from the prescription. The model only changes the timing of heads-ups.

## Getting started

### Use it
Open https://pain-tracker-rosy.vercel.app on your phone and add it to your home screen. Turn on **Auto walk tracking** to try GPS walks.

### Run it locally
Requires Node.js 20.19+ or 22.12+.

```bash
cd app
npm install
npm run dev               # http://localhost:5173
```

After changing `ml/predict.js`, `n8n/code/*.js`, `ml/weights.json` or the demo data, run `npm run engine` in `app/` to rebuild the engine.

## Project structure

```
PainTracker/
├── app/    React + Vite web app (PWA); src/engine/ = all logic
├── n8n/    original n8n workflows (.json), rule/learning code, demo patient seed data
├── ml/     model training + exported weights
├── data/   synthetic data generator + dataset
└── docs/   API contract, n8n workflows, model, demo plan
```

## Data & limitations

- All data is **synthetic** and only reproduces the patterns we programmed into it. It shows the method works, not clinical accuracy.
- One as-needed pain medication per patient. The scheduled medication (Baselinol) comes from the demo history; the app doesn't log it yet.
- Physio appointments are entered in the app (no live calendar connection yet).
- Data lives in one browser: there are no accounts, so entries don't sync between devices. A real app would need patient accounts and a secure server.
- Real-world use would require real, consented, de-identified data, clinical validation and regulatory review.

**Next steps:** survival analysis (uses doses where pain return wasn't observed), multiple medications, calendar sync for appointments, sharing summaries with a prescriber (with patient approval).

## Built with / disclosures

- [n8n](https://n8n.io) Cloud: workflows and Data Tables (hackathon version)
- React + Vite (official `create-vite` React template)
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app/): installable app
- [Vercel](https://vercel.com): hosting
- [Open-Meteo](https://open-meteo.com): weather data
- scikit-learn: model training
- [Claude Code](https://claude.com/claude-code) (Anthropic): coding assistant

## Team

- Reagan Chicoine
- Hamza Riaz
