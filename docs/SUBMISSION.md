# Devpost submission – DRONE SKY RACING – AI Flight Coach

Copy each block into the matching Devpost field. **[TODO]** = fill in after approval/publication.

---

## Project name
DRONE SKY RACING – AI Flight Coach

## Elevator pitch (≤ 200 chars)
A 3D drone-flight trainer whose AI coach reviews every flight with Gemini Nano on-device, falling back to cloud Gemini through Firebase AI Logic hybrid inference.

## Platform / track
Web (Chrome) — Firebase AI Logic hybrid inference with Gemini Nano (`InferenceMode.PREFER_ON_DEVICE`, plus `ONLY_ON_DEVICE` / `ONLY_IN_CLOUD`).

---

## Inspiration
Many people in Japan now learn to fly drones for work, from inspections to farming and filming, and there is a national drone pilot license. Beginners mostly struggle with stick coordination: which stick does what, how to hold altitude, and how to fly with the nose pointing at you. A simulator can measure all of that, but numbers alone don't tell a beginner what to practice next.

A good instructor looks at one flight and says "you pushed throttle the wrong way twice, slow down near the pad, try Lesson 12 next". We wanted that instructor inside the simulator, running privately on the learner's own PC whenever possible.

## What it does
- **Training game.** A 3D drone-flight game with 20 step-by-step practice lessons (takeoff, hovering, pitch / roll / yaw, square, circle, figure-eight, nose-in, gates, slalom, obstacles, tunnel, precision landing, FPV, final challenge) and races. It supports Mode 1 / Mode 2 stick layouts on touch, keyboard or gamepad.
- **Flight measurement.** After every lesson or race, the game measures the flight:
  - control accuracy, altitude stability, time against target, collisions, smoothness
  - landing accuracy and wrong-direction stick inputs per axis
  - for races: lap times, rank and medal targets
- **AI Flight Coach.** One button sends only these numbers to Firebase AI Logic. The AI returns structured coaching in English or Japanese: a summary, strengths, improvements, stick-technique advice, a measurable next goal and a recommended lesson.
- **Recommended lesson.** The recommendation is validated against the real lesson list (L01–L20) and becomes a one-tap "Start this lesson" button. If the model suggests an invalid lesson, the game falls back to its own weak-skill analysis and says so.
- **Honest display.** The UI keeps *measured data* and *AI-generated text* visually separate. It shows which engine wrote the text, On-device AI or Cloud AI, taken directly from the SDK's `response.inferenceSource`.
- **AI menu.** Shows the status (on-device / cloud / downloading / unavailable / offline / error) and lets you choose AUTO / ON-DEVICE / CLOUD. It can prepare the on-device model and shows usage counters and a privacy explanation.

## How we built it
- **Base game.** A custom WebGL2 engine in TypeScript bundled with esbuild, with no game framework. All 3D models, sound and music are generated procedurally in code.
- **Firebase AI Logic.** Setup is `getAI(app, { backend: new GoogleAIBackend() })` plus `getGenerativeModel(ai, { mode, onDeviceParams, inCloudParams })`. The three modes are:
  - **AUTO** = `PREFER_ON_DEVICE` (Gemini Nano in Chrome, with cloud fallback)
  - **ON-DEVICE** = `ONLY_ON_DEVICE` (private; works offline once the model is downloaded)
  - **CLOUD** = `ONLY_IN_CLOUD` (`gemini-3.5-flash-lite`, Gemini Developer API free tier)
- **On-device setup.**
  - `onDeviceParams.createOptions.expectedInputs/Outputs` declares the language (en / ja).
  - The on-device path gets a JSON-schema `promptOptions.responseConstraint` for structured output.
  - `initializeDeviceModel()` is triggered from a user gesture in the AI menu.
- **App Check.** Fraud Defense (formerly reCAPTCHA Enterprise) on the hosted site; the debug provider is used only on localhost.
- **Cost safety on the free tier.**
  - AI calls happen only on button press, never per frame or automatically.
  - An in-flight lock prevents duplicates, followed by a 20-second cooldown and a daily cloud cap.
  - Cloud AI pauses automatically on quota errors; AUTO then tries on-device only.
  - The game is always fully playable without AI.
- **Small footprint.** The Firebase JS SDK 13.4.0 is loaded lazily from the official CDN, so players who never use AI download nothing extra.

## Challenges we ran into
- **SDK detail.** In hybrid mode, passing `inCloudParams` without `inCloudParams.model` throws `AI/no-model`, because the default model applies only when `inCloudParams` is omitted. We now always set `gemini-3.5-flash-lite` explicitly.
- **Trustworthy output from a small model.** Gemini Nano sometimes returned almost-JSON, for example with unescaped quotes or `"0"` as a lesson ID. We added:
  - a JSON-schema `responseConstraint` on the on-device path
  - a tolerant field-by-field parser
  - lesson-ID normalization and validation, so no invalid button is ever shown
- **Honest inference-path display.** We show On-device or Cloud only when `inferenceSource` (`on_device` / `in_cloud`) says so, never by guessing from the selected mode.
- **Age and safety.** The original game is used in an elementary-school workshop, but the Gemini API terms require users to be 18+. We built a completely separate adults-only edition:
  - its own URL and save keys, and no link from the children's version
  - `noindex` / robots / `X-Robots-Tag`
  - an 18+ confirmation plus an access code; the game bundle is AES-256-GCM encrypted with a key derived from that code, so it cannot be loaded without it

  The children's version contains no generative AI and was not modified.
- **App Check provider.** reCAPTCHA Classic (v3) can no longer be newly registered in Firebase App Check, so production uses Fraud Defense (reCAPTCHA Enterprise).

## Accomplishments that we're proud of
- A real hybrid-AI feature that turns raw flight telemetry into concrete coaching and a next lesson inside the game loop. It isn't a chat box bolted onto a game.
- The same UX on-device and in the cloud, with the actual engine shown for every answer.
- Verified on Windows desktop Chrome (Gemini Nano downloaded) with the Firebase Spark (no-cost) plan:

| Mode | Engine (`inferenceSource`) | Time |
|---|---|---|
| CLOUD | `in_cloud` | ≈ 2.3 s |
| ON-DEVICE | `on_device` | ≈ 9–32 s |
| AUTO | `on_device` (on-device was used) | — |

- English and Japanese UI for the main flow and all 20 lessons.

## What we learned
On-device models shine for short, structured, private tasks like "review this one flight", but they need guard rails: schemas, validation and fallbacks. Hybrid inference lets the same feature reach machines without Gemini Nano with no code duplication.

## What's next
- AI-generated personalized drills (custom waypoint courses) from the weakest metric
- A multi-session progress summary
- A safety and regulations Q&A grounded in the quiz content
- Mobile builds

## Built with
TypeScript, WebGL2 (custom engine), esbuild, Firebase AI Logic (Firebase JS SDK 13.4.0: `firebase/ai`, `firebase/app-check`), Gemini Nano (Chrome Prompt API), Gemini Developer API (`gemini-3.5-flash-lite`), Firebase App Check (Fraud Defense / reCAPTCHA Enterprise), Web Crypto API (AES-GCM / PBKDF2), Cloudflare Pages, Playwright (tests), FFmpeg (video)

---

## Project history (transparency)
This is a **new** project. Development started on **Nov 26, 2026**, inside the submission period (which began Nov 11, 2026). The creator first built the base game (3D flight, physics, 20 lessons, races, exploration and quiz) for a Japanese children's drone workshop. A separate children's trial version without any AI is published elsewhere and was not changed.

**Built for the hackathon on top of it (Nov 30 – Dec 1, 2026):**
- all Firebase AI Logic integration: hybrid inference with AUTO / ON-DEVICE / CLOUD, `inferenceSource` display, App Check, quotas, cooldown and error handling
- flight-report extraction from practice and race results
- the AI Flight Coach UI and AI menu
- structured coaching with a validated, one-tap recommended lesson
- the adults-only encrypted access gate, separate save keys and separate build/hosting
- the English UI for the main flow and the English text for all 20 lessons

**Why reuse the game:** it already measures flights precisely across 20 structured lessons, so the AI has real, specific data to coach on.

## Testing instructions for judges (private field)
1. Open **https://drone-sky-racing-ai-coach.pages.dev** in **desktop Chrome**.
2. Tick the 18+ box and enter the access code: **[given in the private testing-instructions field]**.
3. Cloud AI works in any browser. For on-device AI (Chrome 139+): enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, restart Chrome, then open **🤖 AI Flight Coach → Prepare on-device model**.
4. Tap the screen → **Practice** → **Lesson 4 "Hovering"** (or any lesson) → finish it → **AI Coach** → **Analyze my flight with AI**.
5. Switch AUTO / ON-DEVICE / CLOUD. The badge shows the engine reported by the SDK.
6. Press **Start this lesson** to jump to the recommended lesson.
7. Use the **English / 日本語** button on the title screen to switch the UI language.

## Links
- Hosted app: https://drone-sky-racing-ai-coach.pages.dev
- Repository: https://github.com/takkaspringer/drone-sky-racing-ai-flight-coach (Apache-2.0; public after license approval)
- Demo video: **https://youtu.be/NGSn6S3at-E**
