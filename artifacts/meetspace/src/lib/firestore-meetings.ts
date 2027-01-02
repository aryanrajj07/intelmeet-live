import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  or,
  type Unsubscribe,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "./firebase";
import { generateRoomCode, normalizeRoomCode } from "./demo-store";
import { MESSAGE_REACTIONS } from "./emoji-data";

export interface CloudUser {
  uid: string;
  displayName: string;
  photoURL: string;
}

export interface CloudMeeting {
  id: string;
  roomCode: string;
  title: string;
  hostId: string;
  hostName: string;
  status: "active" | "scheduled" | "ended" | "deleted";
  scheduledAt: string | null;
  notes: string;
  memberIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CloudParticipant {
  uid: string;
  displayName: string;
  photoURL?: string;
  audioEnabled: boolean;
  videoEnabled: boolean;
  isHandRaised: boolean;
  isScreenSharing: boolean;
}

export interface CloudChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  time: string;
  createdAtMs: number;
}

export interface CloudMessageReaction {
  id: string;
  messageId: string;
  userId: string;
  emoji: string;
}

export interface CloudFloatingReaction {
  id: string;
  senderId: string;
  senderName: string;
  emoji: string;
  createdAtMs: number;
}

export interface CloudSignal {
  id: string;
  fromUid: string;
  toUid: string;
  type: "offer" | "answer" | "candidate";
  channel: "camera" | "screen";
  payload: string;
}

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === "string") return val;
  if (typeof (val as Timestamp).toDate === "function") {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

function toMs(val: unknown): number {
  if (!val) return Date.now();
  if (typeof (val as Timestamp).toMillis === "function") {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

function sanitizeRoomCode(raw: string): string {
  const cleaned = normalizeRoomCode(raw).replace(/[^A-Z0-9-]/g, "").slice(0, 32);
  return cleaned.length >= 8 ? cleaned : generateRoomCode();
}

function safeHttpsPhoto(url?: string): string {
  return url && /^https:\/\/lh3\.googleusercontent\.com\//.test(url) ? url.slice(0, 1024) : "";
}

function mapMeeting(id: string, data: Record<string, unknown>, notes = ""): CloudMeeting {
  return {
    id,
    roomCode: String(data.roomCode || id),
    title: String(data.title || "Untitled Meeting"),
    hostId: String(data.hostId || ""),
    hostName: String(data.hostName || "Host"),
    status: (data.status as CloudMeeting["status"]) || "active",
    scheduledAt: (data.scheduledAt as string | null) ?? null,
    notes,
    memberIds: Array.isArray(data.memberIds) ? (data.memberIds as string[]) : [],
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

export async function ensureUserProfile(user: CloudUser): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, "users", user.uid);
    const snap = await getDoc(ref);
    const safeName = (user.displayName || "IntelMeet User").slice(0, 80);
    const safePhoto = safeHttpsPhoto(user.photoURL);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: safeName,
        photoURL: safePhoto,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: safeName,
        photoURL: safePhoto,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createCloudMeeting(
  host: CloudUser,
  title: string,
  scheduledAt?: string | null,
  customCode?: string
): Promise<CloudMeeting> {
  const finalCode = customCode ? sanitizeRoomCode(customCode) : generateRoomCode();
  const path = `meetings/${finalCode}`;
  const cleanTitle = (title.trim() || "Instant Video Meeting").slice(0, 160);
  const cleanHostName = (host.displayName || "Host").slice(0, 80);
  const status: CloudMeeting["status"] = scheduledAt ? "scheduled" : "active";

  try {
    await setDoc(doc(db, "meetings", finalCode), {
      roomCode: finalCode,
      title: cleanTitle,
      hostId: host.uid,
      hostName: cleanHostName,
      status,
      scheduledAt: scheduledAt ? scheduledAt.slice(0, 64) : null,
      memberIds: [host.uid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date().toISOString();
    return {
      id: finalCode,
      roomCode: finalCode,
      title: cleanTitle,
      hostId: host.uid,
      hostName: cleanHostName,
      status,
      scheduledAt: scheduledAt || null,
      notes: "",
      memberIds: [host.uid],
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function getCloudMeeting(roomCode: string): Promise<CloudMeeting | null> {
  const code = normalizeRoomCode(roomCode);
  const path = `meetings/${code}`;
  try {
    const snap = await getDoc(doc(db, "meetings", code));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    if (data.status === "deleted") return null;
    const members = Array.isArray(data.memberIds) ? (data.memberIds as string[]) : [];
    let notes = "";
    if (auth.currentUser && members.includes(auth.currentUser.uid)) {
      try {
        const notesSnap = await getDoc(doc(db, "meetings", code, "meta", "notes"));
        if (notesSnap.exists()) {
          notes = String((notesSnap.data() as Record<string, unknown>).content || "");
        }
      } catch {
        // ignore missing notes
      }
    }
    return mapMeeting(snap.id, data, notes);
  } catch (err) {
    const codeStr = (err as { code?: string })?.code || "";
    if (codeStr === "permission-denied") return null;
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function joinOrCreateCloudMeeting(
  roomCode: string,
  user: CloudUser,
  defaultTitle = "Instant Video Meeting"
): Promise<CloudMeeting> {
  const code = sanitizeRoomCode(roomCode);
  let activeCode = code;
  const path = `meetings/${code}`;
  try {
    let ref = doc(db, "meetings", code);
    let snap = await getDoc(ref);

    // Backwards-compatible fallback for older links created without hyphens (e.g. 4M68HBRG4Y)
    if (!snap.exists()) {
      const compact = code.replace(/-/g, "");
      if (compact !== code && compact.length >= 8) {
        const legacyRef = doc(db, "meetings", compact);
        const legacySnap = await getDoc(legacyRef);
        if (legacySnap.exists() && legacySnap.data()?.status !== "deleted") {
          ref = legacyRef;
          snap = legacySnap;
          activeCode = compact;
        }
      }
    }

    if (!snap.exists()) {
      return await createCloudMeeting(user, defaultTitle, null, code);
    }

    const existingData = snap.data() as Record<string, unknown>;
    if (existingData.status === "deleted") {
      throw Object.assign(new Error("This meeting has been deleted."), { isUserFacing: true });
    }

    const existing = mapMeeting(snap.id, existingData);
    const bannedIds = Array.isArray(existingData.bannedIds)
      ? (existingData.bannedIds as string[])
      : [];

    if (bannedIds.includes(user.uid)) {
      throw Object.assign(new Error("You were removed from this meeting by the host."), {
        isUserFacing: true,
      });
    }

    // If the host enters a scheduled or ended meeting, automatically activate it so invited users can join
    if (existing.hostId === user.uid && existing.status !== "active") {
      await updateDoc(ref, {
        status: "active",
        updatedAt: serverTimestamp(),
      });
      existing.status = "active";
    }

    if (!existing.memberIds.includes(user.uid)) {
      if (existing.status !== "active") {
        throw Object.assign(
          new Error(
            existing.status === "scheduled"
              ? "This meeting hasn't started yet. Ask the host to open the room first."
              : "This meeting has already ended."
          ),
          { isUserFacing: true }
        );
      }
      await updateDoc(ref, {
        memberIds: arrayUnion(user.uid),
        updatedAt: serverTimestamp(),
      });
      existing.memberIds = [...existing.memberIds, user.uid];
    }

    try {
      const notesSnap = await getDoc(doc(db, "meetings", activeCode, "meta", "notes"));
      if (notesSnap.exists()) {
        existing.notes = String((notesSnap.data() as Record<string, unknown>).content || "");
      }
    } catch {
      // ignore if notes not created yet
    }
    return existing;
  } catch (err) {
    if (err instanceof Error && (err as { isUserFacing?: boolean }).isUserFacing) {
      throw err;
    }
    const errCode = (err as { code?: string })?.code || "";
    if (errCode === "permission-denied") {
      throw Object.assign(
        new Error(
          "Could not join this meeting. Make sure the room is active and you're signed in with Google."
        ),
        { isUserFacing: true }
      );
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudMeeting(roomCode: string): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  const path = `meetings/${code}`;
  try {
    // Soft-delete prevents orphaned subcollection leaks if a roomCode is ever reused.
    await updateDoc(doc(db, "meetings", code), {
      status: "deleted",
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateCloudNotes(roomCode: string, content: string, uid: string): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  const path = `meetings/${code}/meta/notes`;
  try {
    await setDoc(doc(db, "meetings", code, "meta", "notes"), {
      content: content.slice(0, 10000),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeUserMeetings(
  uid: string,
  onData: (meetings: CloudMeeting[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, "meetings"),
    where("memberIds", "array-contains", uid),
    where("status", "in", ["active", "scheduled", "ended"])
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => mapMeeting(d.id, d.data() as Record<string, unknown>))
        .filter((m) => m.status !== "deleted");
      rows.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onData(rows);
    },
    (err) => {
      if (onError) onError(err);
      console.warn("Firestore list meetings error:", err);
    }
  );
}

// ── Live Room Presence (handles rejoin cleanly without touching immutable joinedAt!) ──
export async function upsertParticipant(
  roomCode: string,
  p: {
    uid: string;
    displayName: string;
    photoURL?: string;
    audioEnabled: boolean;
    videoEnabled: boolean;
    isHandRaised: boolean;
    isScreenSharing: boolean;
  },
  _isInitialJoin = false
): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  const path = `meetings/${code}/participants/${p.uid}`;
  const ref = doc(db, "meetings", code, "participants", p.uid);
  const safePhoto = safeHttpsPhoto(p.photoURL);
  const base = {
    uid: p.uid,
    displayName: (p.displayName || "Participant").slice(0, 80),
    photoURL: safePhoto,
    audioEnabled: p.audioEnabled,
    videoEnabled: p.videoEnabled,
    isHandRaised: p.isHandRaised,
    isScreenSharing: p.isScreenSharing,
    updatedAt: serverTimestamp(),
  };

  const writeOnce = async () => {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, base);
    } else {
      await setDoc(ref, {
        ...base,
        joinedAt: serverTimestamp(),
      });
    }
  };

  try {
    await writeOnce();
  } catch (err) {
    const errCode = (err as { code?: string })?.code || "";
    if (errCode === "permission-denied") {
      // Brief retry in case the memberIds update hasn't propagated across backend nodes yet
      await new Promise((r) => setTimeout(r, 400));
      try {
        await writeOnce();
        return;
      } catch (retryErr) {
        handleFirestoreError(retryErr, OperationType.WRITE, path);
      }
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeParticipant(roomCode: string, uid: string): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  try {
    await deleteDoc(doc(db, "meetings", code, "participants", uid));
  } catch {
    // best-effort leave cleanup
  }
}

export function subscribeParticipants(
  roomCode: string,
  onData: (participants: CloudParticipant[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const code = normalizeRoomCode(roomCode);
  const q = query(collection(db, "meetings", code, "participants"), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            uid: String(data.uid || d.id),
            displayName: String(data.displayName || "Participant"),
            photoURL: data.photoURL ? String(data.photoURL) : "",
            audioEnabled: Boolean(data.audioEnabled),
            videoEnabled: Boolean(data.videoEnabled),
            isHandRaised: Boolean(data.isHandRaised),
            isScreenSharing: Boolean(data.isScreenSharing),
          };
        })
      );
    },
    (err) => {
      if (onError) onError(err);
      console.warn(`Firestore participants listener error (${code}):`, err);
    }
  );
}

// ── Live Chat Messages ───────────────────────────────────────────
export async function sendCloudMessage(
  roomCode: string,
  msg: { senderId: string; senderName: string; text: string; time: string }
): Promise<string> {
  const code = normalizeRoomCode(roomCode);
  const path = `meetings/${code}/messages`;
  try {
    const ref = await addDoc(collection(db, "meetings", code, "messages"), {
      senderId: msg.senderId,
      senderName: msg.senderName.slice(0, 80),
      text: msg.text.slice(0, 2000),
      time: msg.time.slice(0, 20),
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeMessages(
  roomCode: string,
  onData: (messages: CloudChatMessage[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const code = normalizeRoomCode(roomCode);
  const q = query(
    collection(db, "meetings", code, "messages"),
    orderBy("createdAt", "asc"),
    limitToLast(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            senderId: String(data.senderId || ""),
            senderName: String(data.senderName || "Participant"),
            text: String(data.text || ""),
            time: String(data.time || ""),
            createdAtMs: toMs(data.createdAt),
          };
        })
      );
    },
    (err) => {
      if (onError) onError(err);
      console.warn(`Firestore messages listener error (${code}):`, err);
    }
  );
}

// ── Message Emoji Reactions (deterministic IDs prevent duplicate flooding!) ──
export async function toggleCloudMessageReaction(
  roomCode: string,
  messageId: string,
  userId: string,
  emoji: string,
  currentlyReacted: boolean,
  existingDocId?: string
): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  const idx = MESSAGE_REACTIONS.indexOf(emoji as (typeof MESSAGE_REACTIONS)[number]);
  if (idx < 0) return;
  const reactionId = existingDocId || `${messageId}_${userId}_${idx}`;
  const path = `meetings/${code}/messageReactions/${reactionId}`;
  const ref = doc(db, "meetings", code, "messageReactions", reactionId);
  try {
    if (currentlyReacted) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        messageId,
        userId,
        emoji,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeMessageReactions(
  roomCode: string,
  onData: (reactions: CloudMessageReaction[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const code = normalizeRoomCode(roomCode);
  const q = query(collection(db, "meetings", code, "messageReactions"), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            messageId: String(data.messageId || ""),
            userId: String(data.userId || ""),
            emoji: String(data.emoji || ""),
          };
        })
      );
    },
    (err) => {
      if (onError) onError(err);
      console.warn(`Firestore messageReactions listener error (${code}):`, err);
    }
  );
}

// ── Floating Emoji Bursts (bounded query by createdAt >= mountedAt) ──
export async function sendCloudFloatingReaction(
  roomCode: string,
  senderId: string,
  senderName: string,
  emoji: string
): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  const path = `meetings/${code}/reactions`;
  try {
    await addDoc(collection(db, "meetings", code, "reactions"), {
      senderId,
      senderName: senderName.slice(0, 80),
      emoji: emoji.slice(0, 16),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeFloatingReactions(
  roomCode: string,
  onNewReaction: (r: CloudFloatingReaction) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const code = normalizeRoomCode(roomCode);
  const since = Timestamp.fromMillis(Date.now() - 2500);
  const q = query(
    collection(db, "meetings", code, "reactions"),
    where("createdAt", ">=", since),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      snap.docChanges().forEach((change) => {
        if (change.type !== "added") return;
        const data = change.doc.data() as Record<string, unknown>;
        onNewReaction({
          id: change.doc.id,
          senderId: String(data.senderId || ""),
          senderName: String(data.senderName || "Participant"),
          emoji: String(data.emoji || "👍"),
          createdAtMs: toMs(data.createdAt),
        });
      });
    },
    (err) => {
      if (onError) onError(err);
      console.warn(`Firestore reactions listener error (${code}):`, err);
    }
  );
}

// ── WebRTC Peer Signaling ────────────────────────────────────────
export async function sendWebRTCSignal(
  roomCode: string,
  signal: Omit<CloudSignal, "id">
): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  const path = `meetings/${code}/signals`;
  try {
    await addDoc(collection(db, "meetings", code, "signals"), {
      ...signal,
      payload: signal.payload.slice(0, 20000),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeIncomingSignals(
  roomCode: string,
  myUid: string,
  onSignal: (s: CloudSignal) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const code = normalizeRoomCode(roomCode);
  const q = query(
    collection(db, "meetings", code, "signals"),
    or(where("toUid", "==", myUid), where("fromUid", "==", myUid)),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      snap.docChanges().forEach((change) => {
        if (change.type !== "added") return;
        const data = change.doc.data() as Record<string, unknown>;
        if (String(data.toUid) !== myUid) return;
        onSignal({
          id: change.doc.id,
          fromUid: String(data.fromUid || ""),
          toUid: String(data.toUid || ""),
          type: (data.type as CloudSignal["type"]) || "offer",
          channel: (data.channel as CloudSignal["channel"]) || "camera",
          payload: String(data.payload || ""),
        });
      });
    },
    (err) => {
      if (onError) onError(err);
      console.warn(`Firestore signals listener error (${code}):`, err);
    }
  );
}

export async function deleteWebRTCSignal(roomCode: string, signalId: string): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  try {
    await deleteDoc(doc(db, "meetings", code, "signals", signalId));
  } catch {
    // ignore cleanup error
  }
}
