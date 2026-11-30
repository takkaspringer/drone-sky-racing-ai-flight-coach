# DRONE SKY RACING – AI Flight Coach

**ドローンスカイレーシング AIフライトコーチ** — a browser 3D drone-flight training game with a **hybrid on-device / cloud AI flight coach** powered by **Firebase AI Logic** (Web / Chrome track, #BuildHybridAI 2026).

Created by **美味しい果糖 (Kato)**.

**▶ Live demo:** https://drone-sky-racing-ai-coach.pages.dev (adults 18+, access code required — see Devpost testing instructions)  
**▶ Demo video:** https://youtu.be/NGSn6S3at-E (2:06, English captions)

> ⚠️ **Adults only (18+).** This hackathon build calls Google's Gemini API. Under the [Gemini API Additional Terms of Service](https://ai.google.dev/gemini-api/terms), users must be 18 or older, so the hosted build requires an 18+ confirmation **and** an access code. The game bundle itself (`game.bin`) is **AES-256-GCM encrypted** with a key derived from the access code (PBKDF2-SHA256, 300k iterations); the code is not embedded anywhere, so without it neither the game nor its Firebase config can be loaded. The page is also `noindex` and not linked from anywhere public. The separate children's workshop version of the game contains **no generative AI** and sends no data.

---

## What it does

1. You fly a practice lesson (20 lessons, L01–L20) or a race.
2. The game measures the flight on the device. It records control accuracy, altitude stability, time against target, collisions, smoothness, landing accuracy, wrong-direction stick inputs, lap times, rank and more.
3. You press **"Analyze my flight with AI"**. Firebase AI Logic runs a **hybrid inference** request:
   - **AUTO** (`InferenceMode.PREFER_ON_DEVICE`): Gemini Nano runs inside Chrome. If it isn't available, the request falls back to cloud Gemini.
   - **ON-DEVICE** (`ONLY_ON_DEVICE`): the request stays on the device and the data never leaves the PC.
   - **CLOUD** (`ONLY_IN_CLOUD`): cloud Gemini through the Gemini Developer API (free tier).
4. The AI returns structured JSON feedback in **English or Japanese**: summary, what went well, what to improve, stick-technique advice, the next measurable goal, and a **recommended lesson**.
5. The recommended lesson ID is validated against the real lesson list (L01–L20). If the AI suggests an invalid ID, the game's own weak-skill analysis is used instead. A **"Start this lesson"** button launches it directly.

The UI always separates **"Measured by the game (real data)"** from **"AI-generated feedback"**. The AI-generated part shows the actual inference path that the SDK reports (`response.inferenceSource` → `on_device` / `in_cloud`, i.e. `InferenceSource.ON_DEVICE` / `InferenceSource.IN_CLOUD`). The game never guesses this value.

## Firebase AI Logic usage (runtime code)

| What | Where |
|---|---|
| `initializeApp`, `getAI(app, { backend: new GoogleAIBackend() })` | `src/ai/HybridAI.ts` (`init`) |
| `getGenerativeModel(ai, { mode: InferenceMode.PREFER_ON_DEVICE / ONLY_ON_DEVICE / ONLY_IN_CLOUD, onDeviceParams, inCloudParams: { model: 'gemini-3.5-flash-lite', generationConfig } })` | `src/ai/HybridAI.ts` (`model`) |
| `model.initializeDeviceModel()` (on a user gesture) | `src/ai/HybridAI.ts` (`prepareDevice`) |
| `model.generateContent()` + `response.inferenceSource` | `src/ai/HybridAI.ts` (`generate`) |
| App Check: `initializeAppCheck` with `ReCaptchaEnterpriseProvider` (Fraud Defense, production); debug provider on localhost only | `src/ai/HybridAI.ts` (`init`) |
| Prompt built only from measured numbers + JSON parsing + lesson-ID validation | `src/ai/coachUI.ts` |
| What is measured (no personal data) | `src/ai/flightReport.ts`, `src/practice/PracticeScene.ts`, `src/race/RaceScene.ts` |

The Firebase JS SDK (v13.4.0) loads as an ES module from the official `www.gstatic.com/firebasejs/` CDN, and only when an AI feature is first used. If you never press an AI button, the game makes no AI network calls.

> **Note for SDK v13.x:** when you pass `inCloudParams` in hybrid mode you must also set `inCloudParams.model`; otherwise `getGenerativeModel` throws `AI/no-model`. We use `gemini-3.5-flash-lite`, a Gemini Developer API model that needs no billing.

## Verified so far (Dec 1, 2026)
All on Windows desktop Chrome with Gemini Nano downloaded, Firebase Spark plan, App Check (debug provider on localhost):

| Mode | Result in the game | `inferenceSource` | Time |
|---|---|---|---|
| CLOUD (`ONLY_IN_CLOUD`, `gemini-3.5-flash-lite`) | Japanese coaching JSON, recommended lesson L05 | `in_cloud` | ~2.3 s |
| ON-DEVICE (`ONLY_ON_DEVICE`, Gemini Nano) | English coaching JSON (structured output via `responseConstraint`) | `on_device` | ~9–23 s |
| AUTO (`PREFER_ON_DEVICE`) | Japanese coaching JSON | `on_device` | ~12 s |

"Start this lesson" opened the AI-recommended lesson (L05). Small on-device models sometimes return almost-JSON, so a JSON schema `responseConstraint` plus a tolerant parser and lesson-ID validation keep the UI reliable.

## Cost and abuse protection (free tier only)

- The project uses the Firebase **Spark (no-cost) plan** and the **Gemini Developer API free tier**. No billing account is linked.
- The AI runs **only when a button is pressed**. There are no per-frame or automatic repeated calls.
- An in-flight lock prevents duplicate sends, and each send is followed by a **20-second cooldown**.
- A client-side **daily cap of 25 cloud requests**. On-device requests don't count toward it.
- On `429` / quota errors, the cloud AI is paused and the game keeps working. AUTO mode then tries on-device only.
- App Check (Fraud Defense / reCAPTCHA Enterprise in production) protects the cloud endpoint.
- The UI shows the AI status: On-device AI / Cloud AI / Model downloading / AI unavailable / Offline / Connection error.

## Privacy

The AI receives only that flight's numbers: lesson, scores, times, collision count, wrong-direction input counts, stick mode, and assist level. It never receives the player name or other personal data. With on-device AI, nothing leaves the PC. Save data stays in the browser's `localStorage` under its own key (`dsrai.save`), separate from the children's version.

## Run locally

Requirements: Node.js 18+, desktop Chrome 139+ (for on-device AI).

```bash
npm install
cp hackathon/.env.example hackathon/.env   # fill in your own Firebase web config (see below)
npm run dev:ai                             # http://localhost:5173
npm run build:ai                           # production build → build-ai-coach/
node hackathon/make-publish.mjs            # encrypted, access-code-gated publish folder → publish-ai-coach/
```

**Enable on-device AI (Gemini Nano) in Chrome**
1. Open `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` and set it to **Enabled**. Restart Chrome.
2. In the game, open **🤖 AI Flight Coach → Prepare on-device model**. Alternatively, in DevTools run `await LanguageModel.availability()` and then `await LanguageModel.create()`. The first download can take several minutes.

## Firebase setup (Spark plan, no billing)

1. Create a Firebase project. Don't link a billing account.
2. Add a **Web app** and copy its config into `hackathon/.env`. Use `.env.example` as the template.
3. Open **AI Logic → Get started → Gemini Developer API**.
4. Set up **App Check**:
   - Production: register the web app with **Fraud Defense (formerly reCAPTCHA Enterprise)** using a score-based site key created for your hosting domain (reCAPTCHA Classic v3 can no longer be newly registered in Firebase). Put the site key in `RECAPTCHA_V3_SITE_KEY` (the variable name is kept for compatibility).
   - Local development: set `APPCHECK_DEBUG=true` (it's ignored in production builds). Open the app on `localhost`, copy the debug token from the browser console, and register it under **App Check → Apps → Manage debug tokens**. Never commit or share the token.
5. Optionally, enforce App Check for the Firebase AI Logic API after you've confirmed requests are verified.

## Project structure

```
src/ai/          AI Flight Coach (hybrid inference, coach UI, flight report, adults-only gate, English UI)
src/             the game (custom WebGL2 engine, flight model, practice / race / explore / quiz)
data/            lessons (JA + lessons_en.json), courses, drones, quiz
public/          index.html, icons, bundled font (OFL)
scripts/         esbuild build, local server, service worker template
hackathon/       .env.example, AI test page (hackathon/ai-test)
```

## What is new for the hackathon (since Nov 11, 2026)

This is a new project: development started on Nov 26, 2026, inside the submission period. The base game (3D flight, physics, 20 lessons, races, quiz) was built first, for a Japanese elementary-school drone workshop; a separate children's trial version without any AI is published elsewhere and was not changed. The AI Flight Coach edition was then built on top of it from Nov 30 to Dec 1, 2026:

- Firebase AI Logic hybrid inference integration (AUTO / ON-DEVICE / CLOUD, inference-path display, App Check, quotas, cooldown, error recovery)
- Flight-report extraction from practice and race results
- The AI Flight Coach UI (measured vs AI-generated sections, JSON coaching, validated lesson recommendation with one-tap start)
- The AI menu (status, on-device model preparation, usage counters, privacy text)
- Adults-only access gate, separate save key, noindex/robots, and a separate build output
- English UI for the main flow and all 20 lessons

## License

Apache License 2.0 — see `LICENSE`. Third-party notices: `THIRD_PARTY_LICENSES.md`.

Scores in this game are in-game evaluations. They don't certify any drone license. When flying a real drone, follow the laws and rules where you live.
