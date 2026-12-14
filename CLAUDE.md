# PainTracker: hackathon project (UBC LOOP × n8n Buildathon, Nov 14–15 2026)

## Read these first
- `PLAN.md`: roles, task list (A1–A8 app, B1–B9 n8n/model), timeline, deadlines
- `docs/API.md`: request/reply shapes (originally the n8n webhooks; the engine keeps the same shapes)
- `docs/N8N.md`: every n8n workflow, node by node, and the data tables
- `docs/MODEL.md`: the prediction model (personalized Ridge regression + per-patient offset)
- `docs/DEMO.md`: the 3-minute demo video plan

## What it is
A patient-facing web app that learns each patient's personal pain pattern and gives early
heads-ups (e.g. "pain likely back ~3 PM; next dose allowed 2:45 PM"), always within the
patient's prescription limits. Built for the n8n track; now runs fully in the browser.

## Architecture (keep it this way)
Since Dec 2026 the app runs without n8n (the n8n Cloud plan expired). The hackathon version is the
`hackathon-submission` tag.
- `app/`: React + Vite web app (PWA), static on Vercel. Components ONLY display data and collect input.
  They call `app/src/api.js`, which calls the engine.
- `app/src/engine/`: ALL logic (saving data in localStorage, prescription rules, patterns, prediction,
  learning, heads-ups, replies). Plain JS, no React. `index.js` = the workflow glue;
  `generated.js` = built by `npm run engine` from `ml/predict.js`, `n8n/code/*.js`, `ml/weights.json`
  and `n8n/seed/*.csv`. Never edit `generated.js` by hand. No emails.
- `data/`: synthetic dataset (fictional patients; fictional drugs "Baselinol", "DemoRelief"). The live app
  shows the as-needed drug as "Acetaminophen (demo)" (500 mg / 4 h / 3,000 mg max), set in
  `app/scripts/build-engine.js` (`DEMO_MEDICATION`); doses in the history are scaled to match.
- `ml/`: scikit-learn training → `ml/weights.json`; JS prediction helpers.
- `n8n/`: original n8n workflow JSON files + the rule/learning code the engine reuses.

## Rules
- Synthetic / public data only. Never real patient data. "Demo with synthetic data. Not medical advice."
  A real generic drug name is fine for relatability (keep "(demo)" and label-realistic numbers).
- Never suggest a dose outside the prescription. Safety text: "Feeling very drowsy or confused?
  Don't take more. Call 811 or your care team."
- Location: ask permission once; track only while the app is open; compute distance on the
  device; save ONLY {km, minutes}. Never send or store coordinates.
- Secrets/URLs in `app/.env` (gitignored). Never commit keys.
- Disclose all services (n8n, Anthropic Claude, Claude Code, Open-Meteo, Vercel, React+Vite template, etc.).
- Keep code simple and readable. Mobile-first UI. Commit small and often.
- When you finish a task, tick it in `PLAN.md`.
