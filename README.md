# IntelMeet

A modern video meeting workspace built with React, Vite, Tailwind CSS, Socket.IO, and WebRTC — featuring instant video rooms, real-time text chat, a searchable emoji picker, live floating emoji reactions, screen sharing, raised hands, meeting notes, and local WebM recording playback.

## Live Demo

Hosted on GitHub Pages: **https://aryanrajj07.github.io/IntelMeet/**

> Works immediately in your browser with zero setup — open the same invite link in two tabs to test live cross-tab chat, floating emoji reactions, message reactions, and hand raises! When `VITE_API_URL` is configured, it automatically connects to the Express + Socket.IO + MongoDB backend for full multi-device WebRTC video calls.

## Key Features

- **Modern Studio Landing & Pre-Join Lobby**: Interactive live call preview, instant meeting creation, join by room code, and camera/mic check before entering.
- **Video Meetings & Screen Share**: Adaptive participant grid, spotlight screen-share layout, graceful audio/avatar fallback, speaking glow indicators, and keyboard shortcuts (`M` mute, `V` camera, `C` chat, `R` reactions, `H` raise hand).
- **Rich Text Chat & Emojis**: Categorized searchable emoji picker, one-tap emoji strip, big emoji-only rendering, hover emoji reactions on every message, unread badge counter, and transcript copy.
- **Floating Live Reactions**: Send `👍`, `❤️`, `😂`, `👏`, `🎉`, `🔥`, `😮`, and `💯` bursts animating live across the video stage.
- **Meeting Notes & Recordings**: Built-in scratchpad with text export plus local `MediaRecorder` WebM capture stored in IndexedDB for instant replay and download inside the Recordings library.
- **Dual-Mode Architecture**: Instant local workspace + `BroadcastChannel` realtime sync on static hosts (GitHub Pages), plus full Express + Socket.IO + WebRTC backend mode (`artifacts/api-server`) when `VITE_API_URL` is provided.

## Local Development

```bash
# Install dependencies
pnpm install --no-frozen-lockfile

# Run the frontend (works standalone or with VITE_API_URL)
pnpm --filter @workspace/meetspace run dev

# Build for production
pnpm --filter @workspace/meetspace run build

# Run the backend API + Socket.IO server (optional)
PORT=3001 pnpm --filter @workspace/api-server run dev
```

## Project Structure

- `artifacts/meetspace` — React 19 + Vite + Tailwind v4 frontend
- `artifacts/api-server` — Express + Socket.IO + WebRTC signaling & REST API
- `lib/api-client-react`, `lib/api-zod`, `lib/db` — shared API client, schemas, and DB layer
- `.github/workflows/deploy-pages.yml` — automated GitHub Pages deployment
