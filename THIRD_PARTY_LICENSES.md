# Third-party licenses

| Component | Used for | License | Notes |
|---|---|---|---|
| Firebase JS SDK 13.4.0 (`firebase/app`, `firebase/ai`, `firebase/app-check`) | Firebase AI Logic hybrid inference, App Check | Apache-2.0 | Loaded at runtime from Google's official CDN (`https://www.gstatic.com/firebasejs/13.4.0/`); not redistributed in this repo |
| Gemini Nano (Chrome built-in Prompt API) | On-device inference | Google terms | Downloaded by Chrome on the user's device; not included |
| Gemini Developer API | Cloud inference | [Gemini API Terms](https://ai.google.dev/gemini-api/terms) | Users must be 18+ |
| M PLUS Rounded 1c (subset, WOFF2) | UI font | SIL Open Font License 1.1 | Copyright 2016 The Rounded M+ Project Authors. Full text: `public/fonts/OFL.txt` |
| esbuild | Build tool (dev only) | MIT | Copyright (c) 2020 Evan Wallace |
| TypeScript | Type checking (dev only) | Apache-2.0 | Microsoft |
| Playwright | Automated UI tests (dev only) | Apache-2.0 | Microsoft |

All 3D models, stages, textures, icons, music and sound effects are original. They are generated procedurally in code (`src/world`, `src/stages`, `src/audio`), and no third-party art or audio assets are included. Signs use fictional names only.
