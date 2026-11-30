# CareCall 🤝 — a voice-first daily companion for senior citizens in India

CareCall helps elderly people manage reminders, daily schedules, voice notes, appointment checklists
and calls to trusted family members by **speaking naturally** in **Hindi, Hinglish, Punjabi or English**.
The app is mobile-first, with large buttons, high-contrast text and simple navigation.

## What works
| Feature | How to try it (say or type) |
|---|---|
| Create reminder (with confirmation) | "Kal subah 9 baje doctor ke paas jaana hai, mujhe yaad dilana" → **Haan** |
| Asks follow-ups instead of guessing | "Dawai lene ki yaad dilana" → "Kitne baje?" → "9 baje" → "Subah ya shaam?" |
| Read the schedule aloud | "Aaj mere kya kaam hain?" / "Kal ke kaam batao" |
| Edit / delete reminder | "Doctor wala reminder 10 baje badal do" · "Doctor wala reminder hatao" (or ✏️ 🗑️ in Schedule) |
| Call a trusted contact | "Meri beti ko phone lagao" → confirm → demo call screen + real phone-dialer button |
| Voice notes + read back | "Note likho ki doodh wale ko 200 rupaye dene hain" · "Mere notes sunao" |
| Appointment checklist | "Doctor ke liye checklist banao" · "Checklist banao: reports, dawai aur aadhaar card" |
| Family check-in (needs consent) | "Family ko bata do main theek hoon" → asks for permission first → simulated message + optional WhatsApp share |
| Due-reminder alerts | A pop-up is shown and spoken when a reminder is due, with **Done** / **10 min later** |
| Safety | "Bachao / chest pain" → tells the user to call 112 (CareCall is *not* an emergency service) |

**Voice handling:** a single tap starts the mic and it auto-stops (max 12 s). It never records continuously,
and a red privacy bar is visible while it listens. When recognition confidence is low, the app asks
"Did you say…?". When it hears nothing, it offers **Say again / Type / Change language**. For partial
sentences it asks a simple follow-up, and every sensitive action (calls, deletes, check-ins) needs a **Yes**.
Devanagari, Gurmukhi and Roman (Hinglish) transcripts are all understood, including code-switching.

**Honesty:** calls and family messages are simulated and clearly labelled "Demo". The only real actions
are the *Open phone dialer* (`tel:`) and *Send on WhatsApp* links, which the user taps themselves.
All data stays in the browser (localStorage), and no audio is stored.

## Architecture
- `public/` — static mobile web app (vanilla JS, no build step)
  - `js/nlu.js` — offline Hindi/Hinglish/Punjabi/English intent + date/time parser (e.g. "sadhe 9", "kal subah", "parson")
  - `js/i18n.js` — UI labels and spoken replies in 4 languages
  - `js/app.js` — voice loop (Web Speech API for speech-to-text and text-to-speech), confirmation flow, screens
- `lib/understand.js` — optional **Claude** AI layer that turns a sentence into structured JSON (intent, date, time, contact…)
- `server.js` — Express server (static files + `/api/understand` + `/api/health`)
- `api/` — the same endpoints as Vercel serverless functions

Without an API key the app runs in **Offline smart mode** using the built-in parser. With a key it uses
Claude, and still falls back to the offline parser on any error or timeout.

## Run locally
```bash
npm install
cp .env.example .env      # optional: add ANTHROPIC_API_KEY
npm start                 # http://localhost:3000
npm test                  # parser tests
```
Use **Chrome** (desktop or Android) for voice. Microphone access needs `https://` or `localhost`.

## Deploy
- **Vercel:** import the repo with Framework = *Other* and no build command. `public/` is served and `api/` becomes functions. Add env vars in Project → Settings → Environment Variables.
- **Render / Railway:** build `npm install`, start `npm start`, then add the env vars.

## Environment variables (all optional)
| Name | Purpose | Default |
|---|---|---|
| `ANTHROPIC_API_KEY` | Enables the Claude AI understanding layer | *(unset → offline smart mode)* |
| `CLAUDE_MODEL` | Claude model id | `claude-opus-5-5` |
| `CLAUDE_EFFORT` | `low` / `medium` / `high` (low = fastest for voice) | `low` |
| `PORT` | Node server port | `3000` |
| `RATE_LIMIT_PER_MIN` | AI requests per minute per IP (Node server only) | `30` |
