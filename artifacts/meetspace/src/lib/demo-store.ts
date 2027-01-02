export interface LocalUser {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  createdAt: string;
}

export interface LocalParticipant {
  userId: string;
  name: string;
  joinedAt: string;
  leftAt?: string | null;
}

export interface LocalMeeting {
  id: string;
  title: string;
  hostId: string;
  hostName: string;
  roomCode: string;
  status: "scheduled" | "active" | "ended";
  scheduledAt?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  duration?: number | null;
  participants: LocalParticipant[];
  summary?: string | null;
  notes?: string;
  recordingUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalRecordingMeta {
  id: string;
  meetingId: string;
  meetingTitle: string;
  roomCode: string;
  duration: number;
  sizeBytes: number;
  createdAt: string;
  mimeType: string;
}

const USER_KEY = "intelmeet_user";
const TOKEN_KEY = "meetspace_token";
const MEETINGS_KEY = "intelmeet_meetings_v1";
const NOTES_PREFIX = "intelmeet_notes_";
const RECORDINGS_KEY = "intelmeet_recordings_v1";

export const DEMO_TOKEN_PREFIX = "demo-local-";

export function isBackendConfigured(): boolean {
  const url = import.meta.env.VITE_API_URL;
  return Boolean(url && typeof url === "string" && url.trim().length > 0);
}

export function isDemoToken(token: string | null): boolean {
  return Boolean(token && token.startsWith(DEMO_TOKEN_PREFIX));
}

export function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const part = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  return `${part(3)}-${part(4)}-${part(3)}`;
}

export function normalizeRoomCode(raw: string): string {
  let value = (raw || "").trim();
  if (!value) return "";

  // Extract code if user pasted a full invite link (e.g. https://.../room/ABC-DEFG-HIJ?x=1)
  const roomMatch = value.match(/\/room\/([^/?#]+)/i);
  if (roomMatch?.[1]) {
    try {
      value = decodeURIComponent(roomMatch[1]);
    } catch {
      value = roomMatch[1];
    }
  } else {
    value = value.split(/[?#]/)[0] || value;
  }

  const upper = value
    .toUpperCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^A-Z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  // Canonicalize IntelMeet 10-character generated codes (e.g. 4M68HBRG4Y -> 4M6-8HBR-G4Y)
  const compact = upper.replace(/-/g, "");
  if (compact.length === 10 && /^[A-Z0-9]{10}$/.test(compact)) {
    return `${compact.slice(0, 3)}-${compact.slice(3, 7)}-${compact.slice(7, 10)}`;
  }

  return upper.slice(0, 32);
}

export function getAppUrl(path: string): string {
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${window.location.origin}${base}${normalizedPath}`;
}

export function getLocalUser(): LocalUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as LocalUser) : null;
  } catch {
    return null;
  }
}

export function saveLocalUser(user: LocalUser): void {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function createGuestUser(name = "Guest Host", email?: string): { user: LocalUser; token: string } {
  const cleanName = name.trim() || "Guest Host";
  const user: LocalUser = {
    id: `usr_${Math.random().toString(36).slice(2, 10)}`,
    name: cleanName,
    email: email?.trim() || `${cleanName.toLowerCase().replace(/[^a-z0-9]/g, ".")}@intelmeet.demo`,
    avatarUrl: null,
    createdAt: new Date().toISOString(),
  };
  const token = `${DEMO_TOKEN_PREFIX}${user.id}`;
  saveLocalUser(user);
  localStorage.setItem(TOKEN_KEY, token);
  ensureSeedMeetings(user);
  return { user, token };
}

export function ensureSeedMeetings(user: LocalUser): LocalMeeting[] {
  const existing = getLocalMeetings();
  if (existing.length > 0) return existing;

  const now = Date.now();
  const hour = 3600 * 1000;
  const seeded: LocalMeeting[] = [
    {
      id: "mtg_design_sync",
      title: "Product Design Critique",
      hostId: user.id,
      hostName: user.name,
      roomCode: "DES-2048-SYN",
      status: "active",
      scheduledAt: new Date(now + 0.5 * hour).toISOString(),
      startedAt: new Date(now - 0.15 * hour).toISOString(),
      duration: 1800,
      participants: [
        { userId: user.id, name: user.name, joinedAt: new Date(now - 0.15 * hour).toISOString() },
        { userId: "p_maya", name: "Maya Nair", joinedAt: new Date(now - 0.12 * hour).toISOString() },
        { userId: "p_rohan", name: "Rohan Verma", joinedAt: new Date(now - 0.1 * hour).toISOString() },
      ],
      notes: "Review updated video grid layout, emoji reaction burst timing, and mobile control bar spacing.",
      createdAt: new Date(now - 2 * hour).toISOString(),
      updatedAt: new Date(now - 0.1 * hour).toISOString(),
    },
    {
      id: "mtg_sprint_plan",
      title: "Weekly Sprint Planning",
      hostId: user.id,
      hostName: user.name,
      roomCode: "SPR-7741-PLN",
      status: "scheduled",
      scheduledAt: new Date(now + 4 * hour).toISOString(),
      duration: 2700,
      participants: [
        { userId: user.id, name: user.name, joinedAt: new Date(now).toISOString() },
        { userId: "p_maya", name: "Maya Nair", joinedAt: new Date(now).toISOString() },
      ],
      notes: "Confirm release checklist, QA milestones, and live demo slots for Friday.",
      createdAt: new Date(now - 12 * hour).toISOString(),
      updatedAt: new Date(now - 12 * hour).toISOString(),
    },
    {
      id: "mtg_client_demo",
      title: "Client Walkthrough & Q&A",
      hostId: "p_maya",
      hostName: "Maya Nair",
      roomCode: "CLI-5190-QNA",
      status: "scheduled",
      scheduledAt: new Date(now + 26 * hour).toISOString(),
      duration: 3600,
      participants: [
        { userId: "p_maya", name: "Maya Nair", joinedAt: new Date(now).toISOString() },
        { userId: user.id, name: user.name, joinedAt: new Date(now).toISOString() },
        { userId: "p_ananya", name: "Ananya Iyer", joinedAt: new Date(now).toISOString() },
      ],
      createdAt: new Date(now - 24 * hour).toISOString(),
      updatedAt: new Date(now - 24 * hour).toISOString(),
    },
    {
      id: "mtg_kickoff_recap",
      title: "Q1 Architecture Kickoff",
      hostId: user.id,
      hostName: user.name,
      roomCode: "ARC-3302-KCK",
      status: "ended",
      scheduledAt: new Date(now - 48 * hour).toISOString(),
      startedAt: new Date(now - 48 * hour).toISOString(),
      endedAt: new Date(now - 47.2 * hour).toISOString(),
      duration: 2880,
      participants: [
        { userId: user.id, name: user.name, joinedAt: new Date(now - 48 * hour).toISOString() },
        { userId: "p_maya", name: "Maya Nair", joinedAt: new Date(now - 47.9 * hour).toISOString() },
        { userId: "p_rohan", name: "Rohan Verma", joinedAt: new Date(now - 47.9 * hour).toISOString() },
        { userId: "p_kabir", name: "Kabir Mehta", joinedAt: new Date(now - 47.85 * hour).toISOString() },
      ],
      summary:
        "Key Decisions:\n• Standardized on WebRTC peer-to-peer rooms with graceful fallback for low-bandwidth guests.\n• Prioritized live floating emoji reactions and categorized emoji picker inside meeting chat.\n• Agreed to deploy the web workspace directly via GitHub Pages for instant shareable demos.\n\nNext Steps:\n• Share updated room invite flow with design team.\n• Collect feedback on recording playback experience.",
      createdAt: new Date(now - 52 * hour).toISOString(),
      updatedAt: new Date(now - 47.2 * hour).toISOString(),
    },
  ];
  saveLocalMeetings(seeded);
  return seeded;
}

export function getLocalMeetings(): LocalMeeting[] {
  try {
    const raw = localStorage.getItem(MEETINGS_KEY);
    return raw ? (JSON.parse(raw) as LocalMeeting[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalMeetings(meetings: LocalMeeting[]): void {
  localStorage.setItem(MEETINGS_KEY, JSON.stringify(meetings));
}

export function createLocalMeeting(input: {
  title: string;
  scheduledAt?: string | null;
  host: LocalUser;
  roomCode?: string;
}): LocalMeeting {
  const now = new Date().toISOString();
  const meeting: LocalMeeting = {
    id: `mtg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: input.title.trim() || "Untitled Meeting",
    hostId: input.host.id,
    hostName: input.host.name,
    roomCode: input.roomCode ? normalizeRoomCode(input.roomCode) : generateRoomCode(),
    status: input.scheduledAt ? "scheduled" : "active",
    scheduledAt: input.scheduledAt || null,
    startedAt: input.scheduledAt ? null : now,
    duration: null,
    participants: [{ userId: input.host.id, name: input.host.name, joinedAt: now }],
    notes: "",
    createdAt: now,
    updatedAt: now,
  };
  const next = [meeting, ...getLocalMeetings()];
  saveLocalMeetings(next);
  return meeting;
}

export function deleteLocalMeeting(id: string): void {
  saveLocalMeetings(getLocalMeetings().filter((m) => m.id !== id));
}

export function findLocalMeeting(idOrCode: string): LocalMeeting | undefined {
  return getLocalMeetings().find(
    (m) => m.id === idOrCode || m.roomCode.toUpperCase() === idOrCode.toUpperCase()
  );
}

export function getRoomNotes(roomCode: string): string {
  try {
    return localStorage.getItem(`${NOTES_PREFIX}${roomCode.toUpperCase()}`) || "";
  } catch {
    return "";
  }
}

export function saveRoomNotes(roomCode: string, notes: string): void {
  try {
    localStorage.setItem(`${NOTES_PREFIX}${roomCode.toUpperCase()}`, notes);
  } catch {
    // ignore storage quota errors
  }
}

// Local Recordings Metadata + IndexedDB Blob storage
const DB_NAME = "intelmeet_media_db";
const STORE_NAME = "recordings";

function openMediaDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function getLocalRecordings(): LocalRecordingMeta[] {
  try {
    const raw = localStorage.getItem(RECORDINGS_KEY);
    return raw ? (JSON.parse(raw) as LocalRecordingMeta[]) : [];
  } catch {
    return [];
  }
}

export async function saveLocalRecording(meta: LocalRecordingMeta, blob: Blob): Promise<void> {
  const existing = getLocalRecordings();
  localStorage.setItem(RECORDINGS_KEY, JSON.stringify([meta, ...existing]));
  try {
    const db = await openMediaDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(blob, meta.id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // metadata saved even if IndexedDB unavailable
  }
}

export async function getLocalRecordingBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openMediaDB();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteLocalRecording(id: string): Promise<void> {
  const next = getLocalRecordings().filter((r) => r.id !== id);
  localStorage.setItem(RECORDINGS_KEY, JSON.stringify(next));
  try {
    const db = await openMediaDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function avatarColorFor(name: string): string {
  const palette = [
    "bg-teal-600/85 text-teal-50",
    "bg-sky-600/85 text-sky-50",
    "bg-amber-600/85 text-amber-50",
    "bg-emerald-600/85 text-emerald-50",
    "bg-rose-600/85 text-rose-50",
    "bg-cyan-600/85 text-cyan-50",
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return palette[Math.abs(hash) % palette.length];
}
