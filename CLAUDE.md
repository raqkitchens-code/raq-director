# RAQ Director — notes for Claude

- Standalone app. It must not depend on RAQ OS, Supabase or any server; it receives shoot packs (`docs/PACK_FORMAT.md`).
- Keep `connect-src 'self'` in `vercel.json`. Any feature that sends data out needs Khaled's approval first.
- UI text is Egyptian Arabic. English words never inside an Arabic sentence.
- Code via branch → PR → CI → merge commit (DEC-37). Before pushing: `npm run typecheck && npm test && npm run build`.
- Android app: `android/` (Capacitor + `RaqCameraPlugin.java`). Built only in CI (`.github/workflows/android.yml`); the sandbox cannot reach Google's Maven. Install notes in `docs/ANDROID.md`.
- `/family/` («عيلة راق») is a separate static app in `public/family/` (no build step): talking package models for the showroom tablets. Its own manifest and service worker, scope `/family/`. Facts come from RAQ master data; no prices.
- `hub/` («محطة عيلة راق») is a local Node program for the showroom laptop, not deployed to Vercel. It may call the Claude API and a voice service (Khaled approved the live agents 2026-12-10); keys only in env vars on that laptop, never in files. Tests: `cd hub && npm test`. Voice tools in `tools/voices/` (Python, run on the laptop).
