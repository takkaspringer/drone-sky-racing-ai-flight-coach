# Devpost submission – DRONE SKY RACING – AI Flight Coach

> Draft prepared for the creator's review. Items marked **[TODO]** need real values, such as URLs, after you approve publishing.

## Project name
DRONE SKY RACING – AI Flight Coach (ドローンスカイレーシング AIフライトコーチ)

## Elevator pitch (≤ 200 chars)
A 3D drone-flight training game whose AI flight coach reviews every practice flight using Gemini Nano on-device, falling back to cloud Gemini with Firebase AI Logic hybrid inference.

## Platform track
Web / Chrome — Gemini Nano via Firebase AI Logic hybrid inference (`InferenceMode.PREFER_ON_DEVICE`, plus `ONLY_ON_DEVICE` and `ONLY_IN_CLOUD`).

## Inspiration
In Japan, more people are learning to fly drones for work, from inspections to agriculture and filming, and a national drone pilot license now exists. Beginners mostly struggle with stick coordination: which stick controls what, how to hold altitude, and how to fly nose-in. A simulator can measure all of that, but numbers alone don't tell a beginner what to do next. A human instructor would look at the flight and say "you pushed throttle the wrong way twice — slow down near the pad and try Lesson 12 next". We wanted that instructor inside the simulator, available offline and privately on the learner's own PC.

## What it does
- 20 step-by-step practice lessons (takeoff, hovering, pitch/roll/yaw, square, circle, figure-eight, nose-in, gates, slalom, obstacles, tunnel, precision landing, FPV, final challenge) and 3D races, playable with Mode 1 or Mode 2 stick layouts on touch, keyboard or gamepad.
- After each lesson or race, the game measures the flight:
  - control accuracy, altitude stability, time against target, collisions, smoothness, landing accuracy
  - wrong-direction stick inputs per axis
  - lap times, rank, medal targets
- **AI Flight Coach**: one button sends only these numbers to Firebase AI Logic. The AI returns structured JSON coaching in English or Japanese: summary, strengths, improvements, stick-technique advice, a measurable next goal, and a recommended lesson.
- The recommended lesson is **validated against the real lesson list** (L01–L20). A "Start this lesson" button turns the advice into the next practice session in one tap. If the model suggests an invalid lesson, the game falls back to its own weak-skill analysis and says so.
- The UI keeps **measured data** and **AI-generated text** visually separate. It shows which engine produced the text, **On-device AI** or **Cloud AI**, taken directly from the SDK's `response.inferenceSource`.

## How we built it (Firebase AI Logic)
- `getAI(app, { backend: new GoogleAIBackend() })` and `getGenerativeModel(ai, { mode, onDeviceParams, inCloudParams })` with three user-selectable modes:
  - **AUTO** = `PREFER_ON_DEVICE` (Gemini Nano in Chrome, with cloud fallback)
  - **ON-DEVICE** = `ONLY_ON_DEVICE` (fully private, works offline once the model is downloaded)
  - **CLOUD** = `ONLY_IN_CLOUD` (Gemini Developer API free tier)
- SDK v13 detail: in hybrid mode, passing `inCloudParams` requires `inCloudParams.model` (we use `gemini-3.5-flash-lite`, a no-billing Gemini Developer API model). Otherwise `getGenerativeModel` throws `AI/no-model`.
- `initializeDeviceModel()` is triggered from the AI menu with download status. `onDeviceParams.createOptions.expectedInputs/Outputs` declares the language (en / ja).
- **App Check** with reCAPTCHA v3 in production and the debug provider on localhost only.
- Cost safety on the free tier:
  - button-only calls, an in-flight lock, a 20-second cooldown, and a daily cloud cap
  - automatic pause of cloud AI on quota errors, with the game always playable without AI
- The prompt contains only measured numbers and the lesson catalog. No personal data is sent.
- The base game uses a custom WebGL2 engine written in TypeScript, bundled with esbuild, with no game framework. The Firebase SDK is loaded lazily from the official CDN, so players who never use AI download nothing extra.

## Verified results
On Windows desktop Chrome (Gemini Nano downloaded), Firebase Spark plan:
- **CLOUD:** about 2.3 s, `inferenceSource = in_cloud`
- **ON-DEVICE:** about 9–23 s, `on_device`
- **AUTO:** on-device was used (`on_device`)

All three returned structured coaching that the game rendered with a validated, one-tap recommended lesson.

## Challenges
- **Trustworthy output.** Small on-device models can invent numbers or lesson IDs, and in testing Gemini Nano sometimes produced almost-JSON (unescaped quotes, "0" as a lesson ID). We added a JSON-schema `responseConstraint` for the on-device path, a tolerant field-by-field parser, and lesson-ID normalization and validation. We constrain the prompt to measured data, request strict JSON, parse defensively, and validate every lesson ID before offering a button. Measured values are never shown as AI output.
- **Honest inference-path display.** We show On-device or Cloud only when the SDK reports it in `inferenceSource`, never by guessing from the selected mode.
- **Age and safety.** The original game is used in an elementary-school workshop, but the Gemini API terms require users to be 18+. We therefore built a completely separate adults-only build:
  - its own URL, save key, noindex/robots, and an 18+ confirmation plus access code
  - the children's version contains no generative AI and is unchanged

## Accomplishments
- A real hybrid AI feature that turns raw flight telemetry into actionable, game-integrated coaching and a next lesson, not a chat box bolted onto a game.
- Works offline, on-device, with the same UX as the cloud path.
- Bilingual (English / Japanese) UI for the main flow and all 20 lessons.

## What we learned
On-device models shine for short, structured, private tasks like "review this one flight". The cloud fallback keeps the experience consistent on machines without Gemini Nano.

## What's next
- An AI-generated personalized drill (custom waypoint course) from the weakest metric
- A multi-session progress summary
- A safety and regulations Q&A grounded in the quiz content
- Android and iOS builds

## Pre-existing work disclosure
DRONE SKY RACING (the 3D game, lessons, races, quiz) was created **before** the hackathon by the same creator, as a Japanese drone-learning game for children's workshops. Its public trial version is a separate product with no AI.

**Built during the submission period (after Nov 11, 2026):**
- all Firebase AI Logic integration (hybrid inference, modes, App Check, quotas, cooldown, error handling, inference-path display)
- flight-report extraction from practice and race results
- the AI Flight Coach UI and AI menu
- JSON coaching with validated lesson recommendation and one-tap start
- the adults-only gate, separate save key and build
- the English UI for the main flow and the English text for all 20 lessons

**Value of the existing app:** the existing game already measures flights precisely across 20 structured lessons. That gives the AI real, specific data to coach on, which a fresh prototype would not have.

## Testing instructions for judges
1. Open **[TODO hosted URL]** in **desktop Chrome 139+**.
2. Confirm 18+ and enter the access code **[TODO – give in the private testing-instructions field]**.
3. Optional, for on-device AI: enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, restart Chrome, then go to **🤖 AI Flight Coach → Prepare on-device model**.
4. Tap to start → **Practice** → **Lesson 4 "Hovering"** (or any lesson) → finish it → **AI Coach** → **Analyze my flight with AI**.
5. Switch the mode between AUTO, ON-DEVICE and CLOUD. The badge shows the inference path reported by the SDK.
6. Press **Start this lesson** to jump to the recommended lesson.
7. Use the **English / 日本語** button on the title screen to switch the UI language.

## Links
- Repository: **[TODO GitHub URL]** (Apache-2.0)
- Demo video: **[TODO YouTube URL]**
