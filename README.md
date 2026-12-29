# IntelMeet

A modern, mobile-friendly video meeting web app built with React 19, Vite, Tailwind CSS, Firebase Auth (1-click Google Sign-In), Cloud Firestore, and WebRTC — featuring instant video rooms, real-time text chat, a searchable emoji picker, live floating emoji reactions, per-message emoji reactions, screen sharing, raised hands, shared notes, and local WebM recording playback.

## Live Links

- **GitHub Pages (Live)**: https://aryanrajj07.github.io/intelmeet-live/
- **Cloud Run (Live)**: https://intelmeet-1013888170552.asia-southeast1.run.app

## Key Features

- **1-Click Google Sign-In**: Seamless Firebase Auth popup sign-in across the landing page, login/register screens, sidebar, and pre-join lobby (with embedded-browser fallback and local guest preview).
- **Easy Create & Join Meetings**: Start an instant live room in one click or enter any room code / shared `/room/CODE` invite link from any device.
- **Cross-Device Video, Chat & Emojis**:
  - Real-time Cloud Firestore meetings, participants, messages, shared notes, and peer-to-peer WebRTC signaling.
  - Searchable categorized emoji picker, quick-send emoji strip, big emoji-only rendering, hover emoji reactions on every message, and animated floating emoji bursts (`👍 ❤️ 😂 👏 🎉 🔥 😮 💯`).
- **Mobile-Friendly Room Controls**: Compact non-scrolling bottom dock with an always-visible red **Leave** button, `More (⋮)` overflow sheet, `100dvh` safe-area layout, video-first entry on phones, and a Leave button inside the mobile chat drawer.
- **Notes & Recordings**: Shared room notes with `.txt` export and local `MediaRecorder` WebM recordings saved in IndexedDB.

## Local Development

```bash
# Install dependencies
pnpm install --no-frozen-lockfile --ignore-scripts

# Run the frontend
pnpm --filter @workspace/meetspace run dev

# Build for production
pnpm --filter @workspace/meetspace run build
```

## Security & Data Model

- Firestore data model: [`firebase-blueprint.json`](firebase-blueprint.json)
- Hardened Firestore security rules: [`firestore.rules`](firestore.rules)
  - Owner-only `/users` profiles (no enumeration), soft-deleted meetings, member-only notes/chat/presence, `bannedIds` enforcement, server timestamps (`== request.time`), allowlisted emojis, deterministic reaction IDs, bounded query limits, and participant-scoped WebRTC signals.

## Repository Structure

- `artifacts/meetspace` — React 19 + Vite + Tailwind v4 frontend
- `artifacts/api-server` — Optional Express + Socket.IO signaling server
- `deploy-app` — Zero-dependency Node.js SPA server for Cloud Run
- `.github/workflows/deploy-pages.yml` — Automated GitHub Pages deployment
