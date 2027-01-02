import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { useRoute, useLocation } from "wouter";
import {
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  MonitorUp,
  MonitorX,
  PhoneOff,
  MessageSquare,
  Send,
  Users,
  X,
  Link2,
  Check,
  Smile,
  Hand,
  FileText,
  Download,
  Circle,
  Square,
  Copy,
  Sparkles,
  UserPlus,
  AlertCircle,
  MoreVertical,
  CornerUpLeft,
  SlidersHorizontal,
  Wifi,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { BrandLogo } from "@/components/brand-logo";
import { EmojiPickerPanel } from "@/components/emoji-picker";
import { VideoSettingsPanel } from "@/components/video-settings-popover";
import { GoogleSignInButton, OpenInBrowserLink } from "@/components/google-button";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  applyCameraConstraints,
  applyQualityToPeer,
  buildFilterCss,
  getQualityPreset,
  loadSavedFilter,
  loadSavedQuality,
  saveFilterPreference,
  saveQualityPreference,
  type CameraFilterId,
  type FilterAdjustments,
  type VideoQualityId,
} from "@/lib/video-settings";
import {
  QUICK_REACTIONS,
  MESSAGE_REACTIONS,
  isEmojiOnly,
} from "@/lib/emoji-data";
import {
  avatarColorFor,
  findLocalMeeting,
  formatDuration,
  getAppUrl,
  getRoomNotes,
  normalizeRoomCode,
  saveLocalRecording,
  saveRoomNotes,
} from "@/lib/demo-store";
import {
  deleteWebRTCSignal,
  getCloudMeeting,
  joinOrCreateCloudMeeting,
  removeParticipant,
  sendCloudFloatingReaction,
  sendCloudMessage,
  sendWebRTCSignal,
  subscribeFloatingReactions,
  subscribeIncomingSignals,
  subscribeMessageReactions,
  subscribeMessages,
  subscribeParticipants,
  toggleCloudMessageReaction,
  updateCloudNotes,
  upsertParticipant,
  type CloudMessageReaction,
} from "@/lib/firestore-meetings";

interface PeerConn {
  pc: RTCPeerConnection;
  pendingCandidates: RTCIceCandidateInit[];
}

interface ChatMsg {
  id: string;
  senderId: string;
  sender: string;
  text: string;
  time: string;
  reactions?: Record<string, string[]>;
}

interface Participant {
  name: string;
  isScreenSharing?: boolean;
  isHandRaised?: boolean;
  audioEnabled?: boolean;
  videoEnabled?: boolean;
  avatarUrl?: string;
  isSample?: boolean;
}

interface FloatingReaction {
  id: number;
  emoji: string;
  sender: string;
  left: number;
  drift: number;
}

interface HandNotification {
  id: number;
  userId: string;
  name: string;
  raised: boolean;
}

interface ChatPopup {
  id: string;
  sender: string;
  text: string;
  time: string;
}

type SideTab = "chat" | "people" | "notes";

const STUN: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

function RemoteVideo({
  stream,
  name,
  cover = true,
  isMuted,
  isHandRaised,
}: {
  stream: MediaStream;
  name: string;
  cover?: boolean;
  isMuted?: boolean;
  isHandRaised?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);

  return (
    <div className="relative bg-slate-900 rounded-2xl overflow-hidden border border-white/10 shadow-xl w-full h-full">
      <video
        ref={ref}
        autoPlay
        playsInline
        className={`w-full h-full ${cover ? "object-cover" : "object-contain bg-black"}`}
      />
      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/70 to-transparent pointer-events-none" />
      <div className="absolute bottom-3 left-3 flex items-center gap-2 bg-black/60 px-2.5 py-1 rounded-lg text-xs font-medium text-white backdrop-blur-md">
        {isMuted && <MicOff className="w-3 h-3 text-red-400" />}
        {name}
      </div>
      {isHandRaised && <HandBadge />}
    </div>
  );
}

function SpotlightVideo({
  stream,
  label,
  videoRef,
}: {
  stream: MediaStream | null;
  label: string;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
}) {
  const internalRef = useRef<HTMLVideoElement>(null);
  const ref = videoRef ?? internalRef;
  useEffect(() => {
    if (ref.current && stream) ref.current.srcObject = stream;
  }, [stream, ref]);
  return (
    <div className="flex-1 min-w-0 relative rounded-2xl overflow-hidden bg-black border border-teal-500/30 shadow-2xl">
      <video ref={ref} autoPlay playsInline className="w-full h-full object-contain" />
      <div className="absolute top-4 left-4 bg-teal-500/90 text-slate-950 px-3 py-1.5 rounded-lg text-xs font-semibold backdrop-blur-sm flex items-center gap-2">
        <MonitorUp className="w-4 h-4" />
        {label}
      </div>
    </div>
  );
}

function HandBadge() {
  return (
    <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1 shadow-lg z-10 animate-bounce">
      <span className="leading-none">✋</span>
      <span className="hidden sm:inline">Raised</span>
    </div>
  );
}

export default function Room() {
  const [, params] = useRoute("/room/:roomCode");
  const rawRouteCode = params?.roomCode || "INTEL-ROOM";
  const roomCode = normalizeRoomCode(rawRouteCode) || "INTEL-ROOM";
  const [, setLocation] = useLocation();
  const {
    user: authUser,
    isFirebaseAuth,
    enterDemo,
    updateProfileName,
    signInWithGoogle,
    signingInGoogle,
    authError,
    needsExternalBrowser,
    externalUrl,
  } = useAuth();
  const { toast } = useToast();

  // Keep the browser URL canonical so copied invite links always match the exact Firestore room
  useEffect(() => {
    if (params?.roomCode && params.roomCode !== roomCode) {
      setLocation(`/room/${roomCode}`, { replace: true });
    }
  }, [params?.roomCode, roomCode, setLocation]);

  const localMeta = findLocalMeeting(roomCode);
  const [meetingTitle, setMeetingTitle] = useState(localMeta?.title || "IntelMeet Video Room");
  const [lobbyHostName, setLobbyHostName] = useState<string | null>(localMeta?.hostName || null);
  const [lobbyStatus, setLobbyStatus] = useState<string | null>(localMeta?.status || null);

  // Pre-join lobby state
  const [hasJoined, setHasJoined] = useState(false);
  const [cloudRoomActive, setCloudRoomActive] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState(authUser?.name || "Guest Host");
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [previewSampleGuests, setPreviewSampleGuests] = useState(false);

  useEffect(() => {
    if (authUser?.name) {
      setDisplayName(authUser.name);
    }
  }, [authUser?.name]);

  // Fetch live room title/host/status in pre-join lobby when signed in with Google
  useEffect(() => {
    if (hasJoined || !isFirebaseAuth || !roomCode) return;
    let active = true;
    getCloudMeeting(roomCode)
      .then((mtg) => {
        if (!active || !mtg) return;
        setMeetingTitle(mtg.title);
        setLobbyHostName(mtg.hostName);
        setLobbyStatus(mtg.status);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [hasJoined, isFirebaseAuth, roomCode]);

  // Media state
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [remoteScreenStreams, setRemoteScreenStreams] = useState<Record<string, MediaStream>>({});

  // Call controls
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [meetingTime, setMeetingTime] = useState(0);

  // Low-bandwidth & camera enhancement filters (persisted)
  const [initialQuality] = useState(() => loadSavedQuality());
  const [qualityId, setQualityId] = useState<VideoQualityId>(initialQuality.id);
  const [initialFilter] = useState(() => loadSavedFilter());
  const [filterId, setFilterId] = useState<CameraFilterId>(initialFilter.id);
  const [filterAdj, setFilterAdj] = useState<FilterAdjustments>(initialFilter.adj);
  const [showVideoSettings, setShowVideoSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"filters" | "speed">("filters");
  const [showLobbySettings, setShowLobbySettings] = useState(false);

  const qualityPreset = useMemo(() => getQualityPreset(qualityId), [qualityId]);
  const activeFilterCss = useMemo(
    () => buildFilterCss(filterId, filterAdj),
    [filterId, filterAdj]
  );

  // Side panel, chat, emojis, notes (start closed on mobile so video + Leave dock show immediately)
  const [sideTab, setSideTab] = useState<SideTab | null>(() =>
    typeof window !== "undefined" && window.innerWidth >= 640 ? "chat" : null
  );
  const [showMobileMore, setShowMobileMore] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [localMessages, setLocalMessages] = useState<ChatMsg[]>(() => [
    {
      id: "sys_welcome",
      senderId: "system",
      sender: "IntelMeet",
      text: `Welcome to ${roomCode}! Copy the invite link to bring anyone into this call with live chat & emojis. 🎉`,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    },
  ]);
  const [cloudMessages, setCloudMessages] = useState<ChatMsg[]>([]);
  const [cloudMsgReactions, setCloudMsgReactions] = useState<CloudMessageReaction[]>([]);
  const [chatMessage, setChatMessage] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showReactionBar, setShowReactionBar] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [participants, setParticipants] = useState<Record<string, Participant>>({});
  const [handNotifications, setHandNotifications] = useState<HandNotification[]>([]);
  const [chatPopups, setChatPopups] = useState<ChatPopup[]>([]);
  const [replyingPopupId, setReplyingPopupId] = useState<string | null>(null);
  const [popupReplyText, setPopupReplyText] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);
  const [notes, setNotes] = useState(() => getRoomNotes(roomCode));
  const [notesSaved, setNotesSaved] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const lobbyVideoRef = useRef<HTMLVideoElement>(null);
  const localScreenRef = useRef<HTMLVideoElement>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Record<string, PeerConn>>({});
  const screenPeersRef = useRef<Record<string, PeerConn>>({});
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const reactionIdRef = useRef(0);
  const notifCounterRef = useRef(0);
  const prevHandsRef = useRef<Record<string, boolean>>({});
  const popupTimersRef = useRef<Map<string, number>>(new Map());
  const sideTabRef = useRef<SideTab | null>(sideTab);
  const notesTimerRef = useRef<number | null>(null);
  const qualityPresetRef = useRef(qualityPreset);
  const activeFilterCssRef = useRef(activeFilterCss);
  const filterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const filterSourceVideoRef = useRef<HTMLVideoElement | null>(null);
  const filterRafRef = useRef<number | null>(null);
  const processedStreamRef = useRef<MediaStream | null>(null);
  const autoDetectToastedRef = useRef(false);
  const myIdRef = useRef<string>(
    authUser?.id || `guest_${Math.random().toString(36).slice(2, 9)}`
  );
  const displayNameRef = useRef(displayName);
  const authAvatarRef = useRef(authUser?.avatarUrl || "");
  const isMutedRef = useRef(isMuted);
  const isVideoOffRef = useRef(isVideoOff);
  const isHandRaisedRef = useRef(isHandRaised);
  const isScreenSharingRef = useRef(isScreenSharing);

  useEffect(() => {
    if (authUser?.id) myIdRef.current = authUser.id;
    authAvatarRef.current = authUser?.avatarUrl || "";
  }, [authUser?.id, authUser?.avatarUrl]);

  useEffect(() => {
    displayNameRef.current = displayName;
  }, [displayName]);

  useEffect(() => {
    isMutedRef.current = isMuted;
    isVideoOffRef.current = isVideoOff;
    isHandRaisedRef.current = isHandRaised;
    isScreenSharingRef.current = isScreenSharing;
  }, [isMuted, isVideoOff, isHandRaised, isScreenSharing]);

  useEffect(() => {
    qualityPresetRef.current = qualityPreset;
  }, [qualityPreset]);

  useEffect(() => {
    activeFilterCssRef.current = activeFilterCss;
  }, [activeFilterCss]);

  // Attach local camera stream (and send tracks to peers that connected before permission resolved)
  useEffect(() => {
    localStreamRef.current = localStream;
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
    if (lobbyVideoRef.current && localStream) {
      lobbyVideoRef.current.srcObject = localStream;
    }
    if (localStream && cloudRoomActive) {
      const processedTrack = processedStreamRef.current?.getVideoTracks()[0];
      Object.entries(peersRef.current).forEach(([peerUid, { pc }]) => {
        if (pc.connectionState === "closed") return;
        let addedNewTrack = false;
        localStream.getTracks().forEach((track) => {
          const trackToSend =
            track.kind === "video" && processedTrack ? processedTrack : track;
          const existingSender = pc.getSenders().find((s) => s.track?.kind === track.kind);
          if (existingSender) {
            if (existingSender.track !== trackToSend) {
              void existingSender.replaceTrack(trackToSend).catch(() => {});
            }
          } else {
            try {
              pc.addTrack(trackToSend, localStream);
              addedNewTrack = true;
            } catch {
              // ignore if sender state invalid
            }
          }
        });
        if (addedNewTrack && pc.signalingState === "stable") {
          pc.createOffer()
            .then(async (offer) => {
              await pc.setLocalDescription(offer);
              await sendWebRTCSignal(roomCode, {
                fromUid: myIdRef.current,
                toUid: peerUid,
                type: "offer",
                channel: "camera",
                payload: JSON.stringify(offer),
              });
            })
            .catch(() => {});
        }
      });
    }
  }, [localStream, hasJoined, isScreenSharing, cloudRoomActive, roomCode]);

  useEffect(() => {
    screenStreamRef.current = screenStream;
  }, [screenStream]);

  // Notify once if slow network was auto-detected
  useEffect(() => {
    if (initialQuality.autoDetected && !autoDetectToastedRef.current) {
      autoDetectToastedRef.current = true;
      toast({
        title: "Slow connection detected — Data Saver enabled",
        description: "Switched to low-bandwidth video (~120 kbps) so your call stays smooth.",
      });
    }
  }, [initialQuality.autoDetected, toast]);

  // Request camera/mic gracefully on mount using selected quality constraints
  useEffect(() => {
    let active = true;
    const preset = qualityPresetRef.current;

    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError("Camera & mic unavailable — joined in avatar & chat mode.");
      setIsVideoOff(true);
      return;
    }

    if (preset.audioOnly) {
      setIsVideoOff(true);
      navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((audioStream) => {
          if (!active) {
            audioStream.getTracks().forEach((t) => t.stop());
            return;
          }
          setLocalStream(audioStream);
          setMediaError("Audio Only mode active — ultra-low data (~28 kbps).");
        })
        .catch(() => {
          if (!active) return;
          setMediaError("Camera & mic not enabled — you can still chat and share emojis!");
        });
      return () => {
        active = false;
      };
    }

    navigator.mediaDevices
      .getUserMedia({
        video: {
          width: { ideal: preset.width },
          height: { ideal: preset.height },
          frameRate: { ideal: preset.frameRate, max: preset.frameRate },
        },
        audio: true,
      })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        setLocalStream(stream);
        setMediaError(null);
      })
      .catch(() => {
        navigator.mediaDevices
          .getUserMedia({ audio: true })
          .then((audioStream) => {
            if (!active) {
              audioStream.getTracks().forEach((t) => t.stop());
              return;
            }
            setLocalStream(audioStream);
            setIsVideoOff(true);
            setMediaError("No camera detected — joined with microphone and avatar.");
          })
          .catch(() => {
            if (!active) return;
            setIsVideoOff(true);
            setMediaError("Camera & mic not enabled — you can still chat and share emojis!");
          });
      });

    return () => {
      active = false;
    };
  }, []);

  // Meeting timer after joining
  useEffect(() => {
    if (!hasJoined) return;
    const timer = setInterval(() => setMeetingTime((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, [hasJoined]);

  // Merge cloud messages + cloud reactions cleanly
  const messages: ChatMsg[] = useMemo(() => {
    if (!cloudRoomActive) return localMessages;
    const reactionMap = new Map<string, Record<string, string[]>>();
    for (const r of cloudMsgReactions) {
      if (!reactionMap.has(r.messageId)) reactionMap.set(r.messageId, {});
      const byEmoji = reactionMap.get(r.messageId)!;
      if (!byEmoji[r.emoji]) byEmoji[r.emoji] = [];
      if (!byEmoji[r.emoji].includes(r.userId)) byEmoji[r.emoji].push(r.userId);
    }
    const sysMsg: ChatMsg = {
      id: "sys_welcome",
      senderId: "system",
      sender: "IntelMeet",
      text: `Live room ${roomCode} is connected. Share the invite link to bring anyone into this video call & chat! 🎉`,
      time: "",
    };
    return [
      sysMsg,
      ...cloudMessages.map((m) => ({
        ...m,
        reactions: reactionMap.get(m.id) || {},
      })),
    ];
  }, [cloudRoomActive, localMessages, cloudMessages, cloudMsgReactions, roomCode]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sideTab]);

  useEffect(() => {
    sideTabRef.current = sideTab;
    if (sideTab === "chat") {
      setUnreadCount(0);
      setChatPopups([]);
      setReplyingPopupId(null);
      setPopupReplyText("");
      popupTimersRef.current.forEach((timer) => window.clearTimeout(timer));
      popupTimersRef.current.clear();
    }
  }, [sideTab]);

  useEffect(() => {
    const timers = popupTimersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const pausePopupTimer = useCallback((id: string) => {
    const timer = popupTimersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      popupTimersRef.current.delete(id);
    }
  }, []);

  const dismissChatPopup = useCallback(
    (id: string) => {
      pausePopupTimer(id);
      setChatPopups((prev) => prev.filter((p) => p.id !== id));
      setReplyingPopupId((cur) => (cur === id ? null : cur));
    },
    [pausePopupTimer]
  );

  const pushChatPopup = useCallback((msg: { id: string; sender: string; text: string; time: string }) => {
    if (sideTabRef.current === "chat") return;
    const popupId = `${msg.id}_${Date.now()}`;
    setChatPopups((prev) => {
      const next = [...prev, { id: popupId, sender: msg.sender, text: msg.text, time: msg.time }];
      return next.slice(-3);
    });
    const timer = window.setTimeout(() => {
      popupTimersRef.current.delete(popupId);
      setChatPopups((prev) => prev.filter((p) => p.id !== popupId));
      setReplyingPopupId((cur) => (cur === popupId ? null : cur));
    }, 6500);
    popupTimersRef.current.set(popupId, timer);
  }, []);

  const spawnFloatingReaction = useCallback((emoji: string, sender: string) => {
    const id = ++reactionIdRef.current;
    const left = 14 + Math.random() * 72;
    const drift = (Math.random() - 0.5) * 44;
    setFloatingReactions((prev) => [...prev, { id, emoji, sender, left, drift }]);
    setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
    }, 3200);
  }, []);

  const pushHandNotice = useCallback((userId: string, name: string, raised: boolean) => {
    const id = ++notifCounterRef.current;
    setHandNotifications((prev) => [...prev, { id, userId, name, raised }]);
    setTimeout(() => {
      setHandNotifications((prev) => prev.filter((n) => n.id !== id));
    }, 3400);
  }, []);

  // Create WebRTC PeerConnection using Firestore signaling
  const ensurePeer = useCallback(
    (peerUid: string, channel: "camera" | "screen"): PeerConn => {
      const store = channel === "screen" ? screenPeersRef.current : peersRef.current;
      if (store[peerUid]) return store[peerUid];

      const pc = new RTCPeerConnection(STUN);
      const entry: PeerConn = { pc, pendingCandidates: [] };
      store[peerUid] = entry;

      const stream = channel === "screen" ? screenStreamRef.current : localStreamRef.current;
      if (stream) {
        if (channel === "camera") {
          const processedTrack = processedStreamRef.current?.getVideoTracks()[0];
          stream.getTracks().forEach((track) => {
            const trackToSend =
              track.kind === "video" && processedTrack ? processedTrack : track;
            pc.addTrack(trackToSend, stream);
          });
          void applyQualityToPeer(pc, qualityPresetRef.current);
        } else {
          stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        }
      }

      pc.ontrack = (ev) => {
        const remote = ev.streams[0];
        if (!remote) return;
        if (channel === "screen") {
          setRemoteScreenStreams((prev) => ({ ...prev, [peerUid]: remote }));
        } else {
          setRemoteStreams((prev) => ({ ...prev, [peerUid]: remote }));
        }
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate && isFirebaseAuth) {
          void sendWebRTCSignal(roomCode, {
            fromUid: myIdRef.current,
            toUid: peerUid,
            type: "candidate",
            channel,
            payload: JSON.stringify(ev.candidate.toJSON()),
          }).catch(() => {});
        }
      };

      return entry;
    },
    [roomCode, isFirebaseAuth]
  );

  // Realtime Sync once joined: Cloud Firestore (Google Sign-In) OR BroadcastChannel (Local Guest)
  useEffect(() => {
    if (!hasJoined) return;
    const myId = myIdRef.current;
    const myName = displayNameRef.current.trim() || "Participant";

    if (isFirebaseAuth && cloudRoomActive) {
      const unsubs: Array<() => void> = [];
      let didInitMsgs = false;
      let disposed = false;
      let selfHealAttempts = 0;
      const seenMsgIds = new Set<string>();

      const pushMyPresence = () => {
        if (disposed) return;
        void upsertParticipant(
          roomCode,
          {
            uid: myId,
            displayName: displayNameRef.current.trim() || "Participant",
            photoURL: authAvatarRef.current,
            audioEnabled: !isMutedRef.current,
            videoEnabled: !isVideoOffRef.current,
            isHandRaised: isHandRaisedRef.current,
            isScreenSharing: isScreenSharingRef.current,
          },
          false
        ).catch(() => {});
      };

      // Guarantee own presence document exists whenever this live room session starts/reconnects
      pushMyPresence();

      const onPageHide = () => {
        void removeParticipant(roomCode, myId);
      };
      window.addEventListener("pagehide", onPageHide);

      // Presence
      unsubs.push(
        subscribeParticipants(roomCode, (list) => {
          const hasMe = list.some((p) => p.uid === myId);
          if (!hasMe && !disposed && selfHealAttempts < 3) {
            selfHealAttempts += 1;
            pushMyPresence();
          }
          const next: Record<string, Participant> = {};
          const others = list.filter((p) => p.uid !== myId);
          for (const p of others) {
            next[p.uid] = {
              name: p.displayName,
              avatarUrl: p.photoURL || undefined,
              audioEnabled: p.audioEnabled,
              videoEnabled: p.videoEnabled,
              isHandRaised: p.isHandRaised,
              isScreenSharing: p.isScreenSharing,
            };
            const wasRaised = prevHandsRef.current[p.uid];
            if (wasRaised !== undefined && wasRaised !== p.isHandRaised) {
              pushHandNotice(p.uid, p.displayName, p.isHandRaised);
            }
            prevHandsRef.current[p.uid] = p.isHandRaised;

            // Deterministic offerer (higher UID initiates offer) to avoid glare
            if (myId > p.uid && !peersRef.current[p.uid]) {
              const peer = ensurePeer(p.uid, "camera");
              peer.pc
                .createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true })
                .then(async (offer) => {
                  await peer.pc.setLocalDescription(offer);
                  await sendWebRTCSignal(roomCode, {
                    fromUid: myId,
                    toUid: p.uid,
                    type: "offer",
                    channel: "camera",
                    payload: JSON.stringify(offer),
                  });
                })
                .catch(() => {});
            }
          }

          // Clean up departed peers
          for (const existingUid of Object.keys(peersRef.current)) {
            if (!next[existingUid]) {
              peersRef.current[existingUid].pc.close();
              delete peersRef.current[existingUid];
              setRemoteStreams((prev) => {
                const copy = { ...prev };
                delete copy[existingUid];
                return copy;
              });
            }
          }
          setParticipants((prev) => {
            // preserve sample preview guests if user turned them on
            const samples: Record<string, Participant> = {};
            for (const [k, v] of Object.entries(prev)) {
              if (v.isSample) samples[k] = v;
            }
            return { ...samples, ...next };
          });
        })
      );

      // Chat messages
      unsubs.push(
        subscribeMessages(roomCode, (rows) => {
          setCloudMessages(
            rows.map((r) => ({
              id: r.id,
              senderId: r.senderId,
              sender: r.senderName,
              text: r.text,
              time: r.time,
            }))
          );
          if (!didInitMsgs) {
            rows.forEach((r) => seenMsgIds.add(r.id));
            didInitMsgs = true;
            return;
          }
          for (const r of rows) {
            if (seenMsgIds.has(r.id)) continue;
            seenMsgIds.add(r.id);
            if (r.senderId !== myId && sideTabRef.current !== "chat") {
              setUnreadCount((n) => n + 1);
              pushChatPopup({
                id: r.id,
                sender: r.senderName,
                text: r.text,
                time: r.time,
              });
            }
          }
        })
      );

      // Message emoji reactions
      unsubs.push(
        subscribeMessageReactions(roomCode, (rows) => {
          setCloudMsgReactions(rows);
        })
      );

      // Live floating emoji bursts
      unsubs.push(
        subscribeFloatingReactions(roomCode, (r) => {
          if (r.senderId === myId) return;
          spawnFloatingReaction(r.emoji, r.senderName);
        })
      );

      // Incoming WebRTC signals
      unsubs.push(
        subscribeIncomingSignals(roomCode, myId, async (sig) => {
          try {
            const peer = ensurePeer(sig.fromUid, sig.channel);
            const parsed = JSON.parse(sig.payload);
            if (sig.type === "offer") {
              await peer.pc.setRemoteDescription(new RTCSessionDescription(parsed));
              for (const c of peer.pendingCandidates) {
                await peer.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
              }
              peer.pendingCandidates = [];
              const answer = await peer.pc.createAnswer();
              await peer.pc.setLocalDescription(answer);
              if (sig.channel === "camera") {
                void applyQualityToPeer(peer.pc, qualityPresetRef.current);
              }
              await sendWebRTCSignal(roomCode, {
                fromUid: myId,
                toUid: sig.fromUid,
                type: "answer",
                channel: sig.channel,
                payload: JSON.stringify(answer),
              });
            } else if (sig.type === "answer") {
              if (peer.pc.signalingState === "have-local-offer") {
                await peer.pc.setRemoteDescription(new RTCSessionDescription(parsed));
                if (sig.channel === "camera") {
                  void applyQualityToPeer(peer.pc, qualityPresetRef.current);
                }
                for (const c of peer.pendingCandidates) {
                  await peer.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
                }
                peer.pendingCandidates = [];
              }
            } else if (sig.type === "candidate") {
              if (peer.pc.remoteDescription) {
                await peer.pc.addIceCandidate(new RTCIceCandidate(parsed)).catch(() => {});
              } else {
                peer.pendingCandidates.push(parsed);
              }
            }
          } catch {
            // ignore stale signal errors
          } finally {
            void deleteWebRTCSignal(roomCode, sig.id);
          }
        })
      );

      return () => {
        disposed = true;
        window.removeEventListener("pagehide", onPageHide);
        unsubs.forEach((u) => u());
        void removeParticipant(roomCode, myId);
        Object.values(peersRef.current).forEach((p) => p.pc.close());
        Object.values(screenPeersRef.current).forEach((p) => p.pc.close());
        peersRef.current = {};
        screenPeersRef.current = {};
      };
    }

    // Fallback: BroadcastChannel cross-tab realtime sync in local guest mode
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      bc = new BroadcastChannel(`intelmeet-room-${roomCode}`);
      channelRef.current = bc;
      bc.postMessage({ type: "join", userId: myId, userName: myName });

      bc.onmessage = (ev) => {
        const data = ev.data || {};
        if (data.userId === myId) return;

        if (data.type === "join") {
          setParticipants((prev) => ({
            ...prev,
            [data.userId]: { name: data.userName, audioEnabled: true, videoEnabled: true },
          }));
          bc?.postMessage({ type: "here", userId: myId, userName: myName, targetId: data.userId });
        } else if (data.type === "here" && (!data.targetId || data.targetId === myId)) {
          setParticipants((prev) => ({
            ...prev,
            [data.userId]: { name: data.userName, audioEnabled: true, videoEnabled: true },
          }));
        } else if (data.type === "leave") {
          setParticipants((prev) => {
            const next = { ...prev };
            delete next[data.userId];
            return next;
          });
        } else if (data.type === "chat-message") {
          setLocalMessages((prev) => [...prev, data.msg]);
          if (sideTabRef.current !== "chat") {
            setUnreadCount((n) => n + 1);
            pushChatPopup(data.msg);
          }
        } else if (data.type === "emoji-reaction") {
          spawnFloatingReaction(data.emoji, data.userName || "Guest");
        } else if (data.type === "message-reaction") {
          toggleLocalMessageReaction(data.msgId, data.emoji, data.userId);
        } else if (data.type === "raise-hand") {
          setParticipants((prev) => ({
            ...prev,
            [data.userId]: { ...(prev[data.userId] || { name: data.userName }), isHandRaised: true },
          }));
          pushHandNotice(data.userId, data.userName, true);
        } else if (data.type === "lower-hand") {
          setParticipants((prev) => {
            const name = prev[data.userId]?.name || data.userName || "Someone";
            pushHandNotice(data.userId, name, false);
            return {
              ...prev,
              [data.userId]: { ...(prev[data.userId] || { name }), isHandRaised: false },
            };
          });
        } else if (data.type === "media-state") {
          setParticipants((prev) => ({
            ...prev,
            [data.userId]: {
              ...(prev[data.userId] || { name: data.userName || "Guest" }),
              audioEnabled: data.audio,
              videoEnabled: data.video,
            },
          }));
        }
      };
    }

    return () => {
      bc?.postMessage({ type: "leave", userId: myId });
      bc?.close();
      channelRef.current = null;
    };
  }, [hasJoined, isFirebaseAuth, cloudRoomActive, roomCode, ensurePeer, spawnFloatingReaction, pushHandNotice, pushChatPopup]);

  const replaceVideoTrackOnPeers = useCallback((track: MediaStreamTrack | null) => {
    if (!track) return;
    Object.values(peersRef.current).forEach(({ pc }) => {
      const videoSender = pc.getSenders().find((s) => s.track?.kind === "video");
      if (videoSender) {
        void videoSender.replaceTrack(track).catch(() => {});
      }
    });
  }, []);

  const stopFilterPipeline = useCallback(() => {
    if (filterRafRef.current !== null) {
      cancelAnimationFrame(filterRafRef.current);
      filterRafRef.current = null;
    }
    if (filterSourceVideoRef.current) {
      filterSourceVideoRef.current.pause();
      filterSourceVideoRef.current.srcObject = null;
      filterSourceVideoRef.current = null;
    }
    if (processedStreamRef.current) {
      processedStreamRef.current.getTracks().forEach((t) => t.stop());
      processedStreamRef.current = null;
    }
    filterCanvasRef.current = null;
  }, []);

  // Optional offscreen canvas processor so remote callers also receive enhanced video
  // Automatically skipped in Data Saver / Audio Only modes to keep CPU & battery light.
  const shouldProcessOutgoing =
    Boolean(localStream?.getVideoTracks().length) &&
    !isVideoOff &&
    !qualityPreset.reduceMotion &&
    !qualityPreset.audioOnly &&
    activeFilterCss !== "none";

  useEffect(() => {
    const rawVideoTrack = localStream?.getVideoTracks()[0] || null;
    if (!shouldProcessOutgoing || !rawVideoTrack || !localStream) {
      if (processedStreamRef.current) {
        stopFilterPipeline();
        replaceVideoTrackOnPeers(rawVideoTrack);
      }
      return;
    }

    if (typeof document === "undefined") return;
    const testCanvas = document.createElement("canvas");
    const testCtx = testCanvas.getContext("2d");
    if (!testCtx || typeof testCtx.filter !== "string" || typeof testCanvas.captureStream !== "function") {
      return;
    }

    // Already running — activeFilterCssRef drives ctx.filter live with zero restart
    if (processedStreamRef.current) {
      return;
    }

    const srcVideo = document.createElement("video");
    srcVideo.muted = true;
    srcVideo.playsInline = true;
    srcVideo.srcObject = new MediaStream([rawVideoTrack]);
    filterSourceVideoRef.current = srcVideo;
    filterCanvasRef.current = testCanvas;

    let cancelled = false;
    const fps = Math.max(10, Math.min(30, qualityPresetRef.current.frameRate));

    srcVideo
      .play()
      .then(() => {
        if (cancelled) return;
        const w = srcVideo.videoWidth || qualityPresetRef.current.width || 640;
        const h = srcVideo.videoHeight || qualityPresetRef.current.height || 360;
        testCanvas.width = w;
        testCanvas.height = h;

        const renderFrame = () => {
          if (cancelled || !filterCanvasRef.current || !filterSourceVideoRef.current) return;
          const v = filterSourceVideoRef.current;
          const c = filterCanvasRef.current;
          if (v.videoWidth > 0 && (c.width !== v.videoWidth || c.height !== v.videoHeight)) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
          }
          const ctx = c.getContext("2d");
          if (ctx && v.readyState >= 2) {
            ctx.filter = activeFilterCssRef.current || "none";
            ctx.drawImage(v, 0, 0, c.width, c.height);
          }
          filterRafRef.current = requestAnimationFrame(renderFrame);
        };

        renderFrame();
        const captured = testCanvas.captureStream(fps);
        processedStreamRef.current = captured;
        const filteredTrack = captured.getVideoTracks()[0];
        if (filteredTrack) {
          filteredTrack.enabled = rawVideoTrack.enabled;
          replaceVideoTrackOnPeers(filteredTrack);
        }
      })
      .catch(() => {
        // Fallback gracefully to raw camera track + CSS local preview
        stopFilterPipeline();
      });

    return () => {
      cancelled = true;
      stopFilterPipeline();
      const rawTrack = localStreamRef.current?.getVideoTracks()[0] || null;
      replaceVideoTrackOnPeers(rawTrack);
    };
  }, [shouldProcessOutgoing, localStream, stopFilterPipeline, replaceVideoTrackOnPeers]);

  useEffect(() => {
    return () => {
      stopFilterPipeline();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [stopFilterPipeline]);

  const syncMyPresence = useCallback(
    (patch: { audio?: boolean; video?: boolean; hand?: boolean; screen?: boolean }) => {
      const audio = patch.audio ?? !isMuted;
      const video = patch.video ?? !isVideoOff;
      const hand = patch.hand ?? isHandRaised;
      const screen = patch.screen ?? isScreenSharing;

      if (cloudRoomActive && hasJoined) {
        void upsertParticipant(
          roomCode,
          {
            uid: myIdRef.current,
            displayName: displayName.trim() || "Participant",
            photoURL: authUser?.avatarUrl || "",
            audioEnabled: audio,
            videoEnabled: video,
            isHandRaised: hand,
            isScreenSharing: screen,
          },
          false
        ).catch(() => {});
      } else {
        channelRef.current?.postMessage({
          type: "media-state",
          roomCode,
          userId: myIdRef.current,
          userName: displayName,
          audio,
          video,
        });
      }
    },
    [cloudRoomActive, hasJoined, roomCode, displayName, authUser?.avatarUrl, isMuted, isVideoOff, isHandRaised, isScreenSharing]
  );

  const handleQualityChange = useCallback(
    async (nextId: VideoQualityId) => {
      const preset = getQualityPreset(nextId);
      setQualityId(nextId);
      saveQualityPreference(nextId);
      qualityPresetRef.current = preset;

      const stream = localStreamRef.current;

      if (preset.audioOnly) {
        stopFilterPipeline();
        stream?.getVideoTracks().forEach((t) => {
          t.enabled = false;
        });
        setIsVideoOff(true);
        syncMyPresence({ video: false });
        Object.values(peersRef.current).forEach(({ pc }) => {
          void applyQualityToPeer(pc, preset);
        });
        toast({
          title: "Audio Only mode enabled",
          description: "Video paused so voice & chat stay clear on ultra-slow speeds (~28 kbps).",
        });
        return;
      }

      // Leaving Audio Only: acquire a video track if we don't have one yet
      let targetStream = stream;
      const existingVideoTrack = targetStream?.getVideoTracks()[0];
      if (!existingVideoTrack && navigator.mediaDevices?.getUserMedia) {
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: {
              width: { ideal: preset.width },
              height: { ideal: preset.height },
              frameRate: { ideal: preset.frameRate, max: preset.frameRate },
            },
          });
          const newTrack = camStream.getVideoTracks()[0];
          const combined = new MediaStream([
            ...(targetStream ? targetStream.getAudioTracks() : []),
            newTrack,
          ]);
          targetStream = combined;
          localStreamRef.current = combined;
          setLocalStream(combined);
          setIsVideoOff(false);
          setMediaError(null);
          syncMyPresence({ video: true });
          Object.values(peersRef.current).forEach(({ pc }) => {
            const videoSender = pc.getSenders().find((s) => s.track?.kind === "video");
            if (videoSender) {
              void videoSender.replaceTrack(newTrack).catch(() => {});
            } else {
              pc.addTrack(newTrack, combined);
            }
          });
        } catch {
          setMediaError("Could not start camera — continuing with audio & chat.");
        }
      } else if (existingVideoTrack) {
        await applyCameraConstraints(targetStream, preset);
        if (isVideoOff) {
          existingVideoTrack.enabled = true;
          setIsVideoOff(false);
          syncMyPresence({ video: true });
        }
      }

      Object.values(peersRef.current).forEach(({ pc }) => {
        void applyQualityToPeer(pc, preset);
      });

      toast({
        title: `${preset.label} active`,
        description: `${preset.width}×${preset.height} @ ${preset.frameRate}fps (${preset.bandwidthLabel})`,
      });
    },
    [isVideoOff, stopFilterPipeline, syncMyPresence, toast]
  );

  const handleFilterChange = useCallback((nextId: CameraFilterId) => {
    setFilterId(nextId);
    saveFilterPreference(nextId, filterAdj);
  }, [filterAdj]);

  const handleAdjustmentsChange = useCallback((adj: FilterAdjustments) => {
    setFilterAdj(adj);
    saveFilterPreference(filterId, adj);
  }, [filterId]);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    const track = localStream?.getAudioTracks()[0];
    if (track) track.enabled = !nextMuted;
    setIsMuted(nextMuted);
    syncMyPresence({ audio: !nextMuted });
  }, [isMuted, localStream, syncMyPresence]);

  const toggleVideo = useCallback(() => {
    const nextOff = !isVideoOff;
    const track = localStream?.getVideoTracks()[0];
    if (!nextOff && !track && qualityPresetRef.current.audioOnly) {
      void handleQualityChange("balanced");
      return;
    }
    if (track) track.enabled = !nextOff;
    const processedTrack = processedStreamRef.current?.getVideoTracks()[0];
    if (processedTrack) processedTrack.enabled = !nextOff;
    setIsVideoOff(nextOff);
    syncMyPresence({ video: !nextOff });
  }, [isVideoOff, localStream, syncMyPresence, handleQualityChange]);

  const toggleHandRaise = useCallback(() => {
    const next = !isHandRaised;
    const myId = myIdRef.current;
    const name = displayName.trim() || "You";
    setIsHandRaised(next);
    pushHandNotice(myId, name, next);
    syncMyPresence({ hand: next });
    if (!cloudRoomActive) {
      channelRef.current?.postMessage({
        type: next ? "raise-hand" : "lower-hand",
        userId: myId,
        userName: name,
      });
    }
  }, [isHandRaised, displayName, cloudRoomActive, pushHandNotice, syncMyPresence]);

  const sendEmojiReaction = useCallback(
    (emoji: string) => {
      const sender = displayName.trim() || "You";
      spawnFloatingReaction(emoji, sender);
      if (cloudRoomActive) {
        void sendCloudFloatingReaction(roomCode, myIdRef.current, sender, emoji).catch(() => {});
      } else {
        channelRef.current?.postMessage({
          type: "emoji-reaction",
          emoji,
          userId: myIdRef.current,
          userName: sender,
        });
      }
    },
    [cloudRoomActive, roomCode, displayName, spawnFloatingReaction]
  );

  function toggleLocalMessageReaction(msgId: string, emoji: string, actorId: string) {
    setLocalMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId) return m;
        const nextReactions = { ...(m.reactions || {}) };
        const set = new Set(nextReactions[emoji] || []);
        if (set.has(actorId)) set.delete(actorId);
        else set.add(actorId);
        if (set.size === 0) delete nextReactions[emoji];
        else nextReactions[emoji] = Array.from(set);
        return { ...m, reactions: nextReactions };
      })
    );
  }

  const handleToggleMessageReaction = (msgId: string, emoji: string) => {
    if (msgId === "sys_welcome") return;
    const myId = myIdRef.current;
    if (cloudRoomActive) {
      const existing = cloudMsgReactions.find(
        (r) => r.messageId === msgId && r.userId === myId && r.emoji === emoji
      );
      void toggleCloudMessageReaction(
        roomCode,
        msgId,
        myId,
        emoji,
        Boolean(existing),
        existing?.id
      ).catch(() => {});
      return;
    }
    toggleLocalMessageReaction(msgId, emoji, myId);
    channelRef.current?.postMessage({
      type: "message-reaction",
      msgId,
      emoji,
      userId: myId,
    });
  };

  const stopScreenShare = useCallback(async () => {
    screenStream?.getTracks().forEach((t) => t.stop());
    setScreenStream(null);
    setIsScreenSharing(false);
    syncMyPresence({ screen: false });
    Object.values(screenPeersRef.current).forEach((p) => p.pc.close());
    screenPeersRef.current = {};
  }, [screenStream, syncMyPresence]);

  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharing) {
      await stopScreenShare();
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: true,
      });
      setScreenStream(display);
      screenStreamRef.current = display;
      setIsScreenSharing(true);
      if (localScreenRef.current) localScreenRef.current.srcObject = display;
      syncMyPresence({ screen: true });

      if (isFirebaseAuth) {
        for (const peerUid of Object.keys(participants)) {
          if (participants[peerUid]?.isSample) continue;
          const peer = ensurePeer(peerUid, "screen");
          const offer = await peer.pc.createOffer();
          await peer.pc.setLocalDescription(offer);
          await sendWebRTCSignal(roomCode, {
            fromUid: myIdRef.current,
            toUid: peerUid,
            type: "offer",
            channel: "screen",
            payload: JSON.stringify(offer),
          });
        }
      }

      display.getVideoTracks()[0].addEventListener("ended", () => {
        void stopScreenShare();
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.name !== "NotAllowedError") {
        toast({
          title: "Screen share unavailable",
          description: "Your browser blocked or does not support screen capture here.",
          variant: "destructive",
        });
      }
    }
  }, [isScreenSharing, stopScreenShare, syncMyPresence, isFirebaseAuth, participants, ensurePeer, roomCode, toast]);

  const startRecording = () => {
    const sourceStream = screenStream || localStream;
    if (!sourceStream) {
      toast({
        title: "No video or audio stream",
        description: "Enable your camera, mic, or share your screen to start recording.",
        variant: "destructive",
      });
      return;
    }
    try {
      recordedChunksRef.current = [];
      const recorder = new MediaRecorder(sourceStream);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstart = () => {
        setIsRecording(true);
        toast({ title: "Recording started", description: "Press stop anytime to save WebM." });
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
    } catch {
      toast({
        title: "Recording failed",
        description: "MediaRecorder could not capture this stream.",
        variant: "destructive",
      });
    }
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    recorder.onstop = async () => {
      const blob = new Blob(recordedChunksRef.current, { type: "video/webm" });
      await saveLocalRecording(
        {
          id: `rec_${Date.now().toString(36)}`,
          meetingId: localMeta?.id || roomCode,
          meetingTitle,
          roomCode,
          duration: meetingTime,
          sizeBytes: blob.size,
          createdAt: new Date().toISOString(),
          mimeType: "video/webm",
        },
        blob
      );
      toast({
        title: "Recording saved!",
        description: "Available anytime in your Recordings library.",
      });
      recordedChunksRef.current = [];
      mediaRecorderRef.current = null;
    };
    recorder.stop();
    setIsRecording(false);
  };

  const sendChatMessage = (e?: React.FormEvent, overrideText?: string) => {
    if (e) e.preventDefault();
    const content = (overrideText ?? chatMessage).trim();
    if (!content) return;
    const sender = displayName.trim() || "You";
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    if (cloudRoomActive) {
      void sendCloudMessage(roomCode, {
        senderId: myIdRef.current,
        senderName: sender,
        text: content,
        time,
      }).catch(() => {
        toast({
          title: "Message failed to send",
          description: "Please check your connection and try again.",
          variant: "destructive",
        });
      });
    } else {
      const msg: ChatMsg = {
        id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: myIdRef.current,
        sender,
        text: content,
        time,
      };
      setLocalMessages((prev) => [...prev, msg]);
      channelRef.current?.postMessage({ type: "chat-message", userId: myIdRef.current, msg });
    }

    if (overrideText === undefined) setChatMessage("");
    setShowEmojiPicker(false);
  };

  const copyMeetingLink = useCallback(() => {
    const url = getAppUrl(`/room/${roomCode}`);
    navigator.clipboard?.writeText(url).catch(() => {});
    setLinkCopied(true);
    toast({ title: "Invite link copied", description: url });
    setTimeout(() => setLinkCopied(false), 2000);
  }, [roomCode, toast]);

  const copyTranscript = () => {
    const text = messages.map((m) => `[${m.time}] ${m.sender}: ${m.text}`).join("\n");
    navigator.clipboard?.writeText(text).catch(() => {});
    toast({ title: "Chat transcript copied" });
  };

  const handleNotesChange = (val: string) => {
    setNotes(val);
    saveRoomNotes(roomCode, val);
    setNotesSaved(true);
    if (cloudRoomActive) {
      if (notesTimerRef.current) window.clearTimeout(notesTimerRef.current);
      notesTimerRef.current = window.setTimeout(() => {
        void updateCloudNotes(roomCode, val, myIdRef.current).catch(() => {});
      }, 600);
    }
    setTimeout(() => setNotesSaved(false), 1200);
  };

  const downloadNotes = () => {
    const blob = new Blob([notes], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `intelmeet-${roomCode.toLowerCase()}-notes.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleJoinRoom = async (asGuestFallback = false) => {
    const finalName = displayName.trim() || authUser?.name || "Guest Host";
    displayNameRef.current = finalName;
    setJoinError(null);
    setJoining(true);
    try {
      if (isFirebaseAuth && authUser) {
        myIdRef.current = authUser.id;
        authAvatarRef.current = authUser.avatarUrl || "";
        const mtg = await joinOrCreateCloudMeeting(
          roomCode,
          { uid: authUser.id, displayName: finalName, photoURL: authUser.avatarUrl || "" },
          meetingTitle
        );
        const targetCode = mtg.roomCode;
        setMeetingTitle(mtg.title);
        setLobbyHostName(mtg.hostName);
        setLobbyStatus(mtg.status);
        if (mtg.notes && !notes) setNotes(mtg.notes);
        await upsertParticipant(
          targetCode,
          {
            uid: authUser.id,
            displayName: finalName,
            photoURL: authUser.avatarUrl || "",
            audioEnabled: !isMuted,
            videoEnabled: !isVideoOff,
            isHandRaised: false,
            isScreenSharing: false,
          },
          true
        );
        if (targetCode !== roomCode) {
          setLocation(`/room/${targetCode}`, { replace: true });
        }
        setCloudRoomActive(true);
        setHasJoined(true);
        return;
      }

      if (!asGuestFallback && !authUser) {
        enterDemo(finalName);
      } else if (finalName !== authUser?.name) {
        updateProfileName(finalName);
      }
      setCloudRoomActive(false);
      setHasJoined(true);
    } catch (err) {
      setCloudRoomActive(false);
      const message =
        err instanceof Error && !err.message.startsWith("{")
          ? err.message
          : "Could not join this live meeting. Please check your connection and try again.";
      setJoinError(message);
      toast({
        title: "Could not join meeting",
        description: message,
        variant: "destructive",
      });
    } finally {
      setJoining(false);
    }
  };

  const handleGoogleJoin = async () => {
    setJoinError(null);
    const signedIn = await signInWithGoogle();
    if (!signedIn) return;
    const finalName = signedIn.name || displayName.trim() || "Participant";
    setDisplayName(finalName);
    displayNameRef.current = finalName;
    myIdRef.current = signedIn.id;
    authAvatarRef.current = signedIn.avatarUrl || "";
    setJoining(true);
    try {
      const mtg = await joinOrCreateCloudMeeting(
        roomCode,
        { uid: signedIn.id, displayName: finalName, photoURL: signedIn.avatarUrl || "" },
        meetingTitle
      );
      const targetCode = mtg.roomCode;
      setMeetingTitle(mtg.title);
      setLobbyHostName(mtg.hostName);
      setLobbyStatus(mtg.status);
      if (mtg.notes) setNotes(mtg.notes);
      await upsertParticipant(
        targetCode,
        {
          uid: signedIn.id,
          displayName: finalName,
          photoURL: signedIn.avatarUrl || "",
          audioEnabled: !isMuted,
          videoEnabled: !isVideoOff,
          isHandRaised: false,
          isScreenSharing: false,
        },
        true
      );
      if (targetCode !== roomCode) {
        setLocation(`/room/${targetCode}`, { replace: true });
      }
      setCloudRoomActive(true);
      setHasJoined(true);
    } catch (err) {
      setCloudRoomActive(false);
      const message =
        err instanceof Error && !err.message.startsWith("{")
          ? err.message
          : "Signed in, but could not join the meeting yet. Please try clicking Join Meeting Now.";
      setJoinError(message);
      toast({
        title: "Could not join meeting",
        description: message,
        variant: "destructive",
      });
    } finally {
      setJoining(false);
    }
  };

  const leaveMeeting = () => {
    if (isRecording) stopRecording();
    stopFilterPipeline();
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStream?.getTracks().forEach((t) => t.stop());
    if (cloudRoomActive) {
      void removeParticipant(roomCode, myIdRef.current);
    } else {
      channelRef.current?.postMessage({ type: "leave", userId: myIdRef.current });
    }
    setLocation(authUser ? "/dashboard" : "/");
  };

  // Keyboard shortcuts
  useEffect(() => {
    if (!hasJoined) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const k = e.key.toLowerCase();
      if (k === "m") toggleMute();
      else if (k === "v") toggleVideo();
      else if (k === "h") toggleHandRaise();
      else if (k === "c") setSideTab((cur) => (cur === "chat" ? null : "chat"));
      else if (k === "r") setShowReactionBar((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hasJoined, toggleMute, toggleVideo, toggleHandRaise]);

  const toggleSamplePreview = () => {
    const next = !previewSampleGuests;
    setPreviewSampleGuests(next);
    if (next) {
      const mayaImg = `${import.meta.env.BASE_URL}images/maya.jpg`;
      setParticipants((prev) => ({
        ...prev,
        sample_maya: {
          name: "Maya Nair",
          audioEnabled: true,
          videoEnabled: true,
          avatarUrl: mayaImg,
          isSample: true,
        },
        sample_rohan: {
          name: "Rohan Verma",
          audioEnabled: false,
          videoEnabled: false,
          isSample: true,
        },
      }));
      if (!cloudRoomActive) {
        const sampleMsg = {
          id: `sample_${Date.now()}`,
          senderId: "sample_maya",
          sender: "Maya Nair",
          text: "Hey! The audio and video grid look super sharp today 👋✨",
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        };
        setLocalMessages((prev) => [...prev, sampleMsg]);
        if (sideTabRef.current !== "chat") {
          setUnreadCount((n) => n + 1);
          pushChatPopup(sampleMsg);
        }
      }
      spawnFloatingReaction("🎉", "Maya Nair");
    } else {
      setParticipants((prev) => {
        const nextP = { ...prev };
        delete nextP.sample_maya;
        delete nextP.sample_rohan;
        return nextP;
      });
    }
  };

  // ── PRE-JOIN LOBBY ────────────────────────────────────────────────
  if (!hasJoined) {
    return (
      <div
        className={`min-h-[100dvh] bg-background text-foreground flex flex-col ${
          qualityPreset.reduceMotion ? "low-motion" : ""
        }`}
      >
        <header className="h-16 px-5 sm:px-8 border-b border-white/[0.06] flex items-center justify-between">
          <button
            type="button"
            onClick={() => setLocation(authUser ? "/dashboard" : "/")}
            className="hover:opacity-90 transition-opacity cursor-pointer"
          >
            <BrandLogo size="md" />
          </button>
          <span className="font-mono text-xs bg-white/[0.06] px-3 py-1 rounded-full text-slate-300">
            {roomCode}
          </span>
        </header>

        <main className="flex-1 flex items-center justify-center p-5 sm:p-8">
          <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-3">
              <div className="relative aspect-video rounded-2xl overflow-hidden bg-slate-900 border border-white/10 shadow-2xl">
                {localStream && !isVideoOff ? (
                  <video
                    ref={lobbyVideoRef}
                    autoPlay
                    playsInline
                    muted
                    style={activeFilterCss !== "none" ? { filter: activeFilterCss } : undefined}
                    className="w-full h-full object-cover scale-x-[-1]"
                  />
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-slate-900 to-slate-950">
                    {authUser?.avatarUrl ? (
                      <img
                        src={authUser.avatarUrl}
                        alt={displayName}
                        className="w-20 h-20 rounded-full object-cover border-2 border-teal-400/50 shadow-xl"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div
                        className={`w-20 h-20 rounded-full flex items-center justify-center text-3xl font-display font-bold shadow-xl ${avatarColorFor(
                          displayName
                        )}`}
                      >
                        {(displayName || "G")[0]?.toUpperCase()}
                      </div>
                    )}
                    <p className="text-xs text-slate-400 px-4 text-center">
                      {mediaError || "Camera is turned off"}
                    </p>
                  </div>
                )}

                <div className="absolute top-3 left-3 flex items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold backdrop-blur-md border ${
                      qualityId === "datasaver" || qualityId === "audio"
                        ? "bg-amber-500/20 border-amber-400/40 text-amber-200"
                        : "bg-black/50 border-white/15 text-slate-200"
                    }`}
                  >
                    <Wifi className="w-3 h-3" />
                    {qualityPreset.shortLabel}
                  </span>
                </div>

                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-black/55 backdrop-blur-xl px-3 py-2 rounded-full border border-white/10">
                  <button
                    type="button"
                    onClick={toggleMute}
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      isMuted ? "bg-red-500 text-white" : "bg-white/12 text-white hover:bg-white/20"
                    }`}
                    title={isMuted ? "Unmute" : "Mute"}
                  >
                    {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={toggleVideo}
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      isVideoOff ? "bg-red-500 text-white" : "bg-white/12 text-white hover:bg-white/20"
                    }`}
                    title={isVideoOff ? "Turn on camera" : "Turn off camera"}
                  >
                    {isVideoOff ? <VideoOff className="w-4 h-4" /> : <VideoIcon className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLobbySettings((v) => !v)}
                    className={`h-10 px-3.5 rounded-full flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      showLobbySettings
                        ? "bg-teal-500 text-slate-950 font-semibold"
                        : "bg-white/12 text-white hover:bg-white/20"
                    }`}
                    title="Camera filters & slow-internet speed mode"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Filters &amp; Speed</span>
                  </button>
                </div>
              </div>

              {showLobbySettings && (
                <VideoSettingsPanel
                  compact
                  qualityId={qualityId}
                  onChangeQuality={(id) => void handleQualityChange(id)}
                  filterId={filterId}
                  onChangeFilter={handleFilterChange}
                  adjustments={filterAdj}
                  onChangeAdjustments={handleAdjustmentsChange}
                  onClose={() => setShowLobbySettings(false)}
                />
              )}

              <p className="text-[11px] text-slate-500 text-center">
                Shortcuts inside room: <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06]">M</kbd> mute,{" "}
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06]">V</kbd> camera,{" "}
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06]">C</kbd> chat,{" "}
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06]">R</kbd> reactions
              </p>
            </div>

            <div className="lg:col-span-5 surface-panel rounded-2xl border border-white/10 p-6 sm:p-7 space-y-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <p className="text-xs font-medium text-teal-400 uppercase tracking-wider">
                    {isFirebaseAuth ? "Live Room Ready" : "Join Live Call"}
                  </p>
                  {lobbyStatus === "active" && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold">
                      Live Now
                    </span>
                  )}
                  {lobbyStatus === "scheduled" && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[10px] font-semibold">
                      Scheduled
                    </span>
                  )}
                </div>
                <h1 className="text-2xl font-bold text-slate-50">{meetingTitle}</h1>
                <p className="text-xs text-slate-400 mt-1">
                  {isFirebaseAuth
                    ? lobbyHostName
                      ? `Hosted by ${lobbyHostName} • Joining as ${authUser?.name} with live video, chat & emojis.`
                      : `Joining as ${authUser?.name} — real-time video, chat & emojis enabled.`
                    : "Sign in with Google to be added to this meeting so the host & others can see you."}
                </p>
              </div>

              {joinError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-500/10 border border-red-400/35 p-3 text-xs text-red-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
                  <span>{joinError}</span>
                </div>
              )}

              {!isFirebaseAuth ? (
                <>
                  <GoogleSignInButton
                    onClick={() => void handleGoogleJoin()}
                    loading={signingInGoogle || joining}
                    size="lg"
                    label="Sign in with Google & Join Live"
                    className="w-full h-12 text-sm shadow-lg shadow-teal-950/30"
                  />

                  {authError && (
                    <div
                      role="alert"
                      className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-3 text-xs text-amber-200 space-y-2"
                    >
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                        <span>{authError}</span>
                      </div>
                      {needsExternalBrowser && <OpenInBrowserLink url={externalUrl} className="w-full" />}
                    </div>
                  )}

                  <div className="relative py-1">
                    <div className="absolute inset-0 flex items-center">
                      <span className="w-full border-t border-white/[0.08]" />
                    </div>
                    <div className="relative flex justify-center text-[10px] uppercase">
                      <span className="bg-[#111720] px-2.5 text-slate-500">or preview offline</span>
                    </div>
                  </div>
                </>
              ) : null}

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300" htmlFor="lobby-name">
                  Display Name
                </label>
                <Input
                  id="lobby-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your name"
                  onKeyDown={(e) => e.key === "Enter" && void handleJoinRoom(!isFirebaseAuth)}
                  className="h-11 bg-white/[0.04] border-white/10 rounded-xl focus-visible:ring-teal-500/60"
                />
              </div>

              <Button
                id="join-meeting-now"
                disabled={joining}
                onClick={() => void handleJoinRoom(!isFirebaseAuth)}
                className={`w-full h-11 rounded-xl font-semibold text-sm cursor-pointer ${
                  isFirebaseAuth
                    ? "bg-teal-500 hover:bg-teal-400 text-slate-950 h-12 text-base shadow-xl shadow-teal-950/50"
                    : "bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-white/10"
                }`}
              >
                {joining
                  ? "Joining..."
                  : isFirebaseAuth
                  ? "Join Meeting Now"
                  : "Offline Preview (not visible to others)"}
              </Button>

              <button
                type="button"
                onClick={copyMeetingLink}
                className="w-full flex items-center justify-center gap-2 text-xs text-slate-400 hover:text-slate-100 py-1 transition-colors cursor-pointer"
              >
                {linkCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Invite link copied
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5" />
                    Copy invite link to share
                  </>
                )}
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ── ACTIVE VIDEO ROOM ──────────────────────────────────────────────
  const screenSharingUserId = Object.entries(participants).find(([, p]) => p.isScreenSharing)?.[0];
  const activeSpotlight = screenSharingUserId || null;
  const spotlightStream = isScreenSharing
    ? screenStream
    : activeSpotlight
    ? remoteScreenStreams[activeSpotlight]
    : null;
  const spotlightLabel = isScreenSharing
    ? "You (Presenting)"
    : activeSpotlight
    ? `${participants[activeSpotlight]?.name || "Guest"} (Presenting)`
    : "";

  const participantEntries = Object.entries(participants);
  const participantCount = participantEntries.length + 1;
  const raisedHandCount =
    participantEntries.filter(([, p]) => p.isHandRaised).length + (isHandRaised ? 1 : 0);

  return (
    <div
      className={`h-[100dvh] w-full bg-[#090D12] text-slate-100 flex overflow-hidden ${
        qualityPreset.reduceMotion ? "low-motion" : ""
      }`}
    >
      {/* Hand-raise notifications */}
      <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 pointer-events-none">
        {handNotifications.map((n) => (
          <div
            key={n.id}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium shadow-xl backdrop-blur-xl border ${
              n.raised
                ? "bg-amber-400/20 border-amber-400/40 text-amber-200"
                : "bg-slate-800/90 border-white/10 text-slate-300"
            }`}
          >
            <span>✋</span>
            <span>{n.raised ? `${n.name} raised their hand` : `${n.name} lowered their hand`}</span>
          </div>
        ))}
      </div>

      {/* Main Stage Column */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        <header className="h-14 px-4 sm:px-6 flex items-center justify-between border-b border-white/[0.06] bg-[#0B0F14]/90 backdrop-blur-md z-10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size="sm" showText={false} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold text-slate-100 truncate">{meetingTitle}</h1>
                {cloudRoomActive ? (
                  <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold">
                    Live Cloud • {participantCount}
                  </span>
                ) : (
                  <span
                    title={joinError || "Sign in with Google to join the live call with other devices"}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[10px] font-semibold shrink-0"
                  >
                    Offline Preview
                  </span>
                )}
                {isRecording && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/35 text-red-300 text-[10px] font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                    REC
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
                <span>{roomCode}</span>
                <span>•</span>
                <span className="text-teal-400">{formatDuration(meetingTime)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                setShowReactionBar(false);
                setShowMobileMore(false);
                if (showVideoSettings && settingsTab === "speed") {
                  setShowVideoSettings(false);
                } else {
                  setSettingsTab("speed");
                  setShowVideoSettings(true);
                }
              }}
              title="Video speed & data saver settings"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                qualityId === "datasaver" || qualityId === "audio"
                  ? "bg-amber-500/15 border-amber-400/35 text-amber-200 hover:bg-amber-500/25"
                  : "bg-teal-500/10 border-teal-400/25 text-teal-200 hover:bg-teal-500/20"
              }`}
            >
              <Wifi className="w-3 h-3 shrink-0" />
              <span>{qualityPreset.shortLabel}</span>
            </button>

            {participantEntries.filter(([, p]) => !p.isSample).length === 0 && (
              <button
                type="button"
                onClick={toggleSamplePreview}
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  previewSampleGuests
                    ? "bg-teal-500/15 border-teal-500/40 text-teal-300"
                    : "bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {previewSampleGuests ? "Hide Sample Guests" : "Preview Group Call"}
              </button>
            )}

            <button
              type="button"
              onClick={copyMeetingLink}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all border cursor-pointer whitespace-nowrap shrink-0 ${
                linkCopied
                  ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
                  : "bg-white/[0.05] border-white/10 text-slate-200 hover:bg-white/[0.1]"
              }`}
            >
              {linkCopied ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{linkCopied ? "Copied!" : "Copy Invite"}</span>
            </button>
          </div>
        </header>

        {/* Floating Emoji Reaction Overlay */}
        <div className="pointer-events-none absolute inset-x-0 bottom-20 top-14 overflow-hidden z-30">
          {floatingReactions.map((r) => (
            <div
              key={r.id}
              style={{
                left: `${r.left}%`,
                bottom: "12px",
                ["--drift-x" as string]: `${r.drift}px`,
              }}
              className="absolute flex flex-col items-center animate-emoji-float"
            >
              <span className="text-4xl sm:text-5xl drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]">
                {r.emoji}
              </span>
              <span className="mt-1 px-2 py-0.5 rounded-full bg-black/65 backdrop-blur-md text-[10px] font-medium text-slate-200 border border-white/10 whitespace-nowrap">
                {r.sender}
              </span>
            </div>
          ))}
        </div>

        {/* Live Chat Pop-Up Overlay (visible over video when chat is closed) */}
        {chatPopups.length > 0 && sideTab !== "chat" && !showMobileMore && !showReactionBar && !showVideoSettings && (
          <div
            aria-live="polite"
            className={`${
              sideTab !== null ? "hidden sm:flex" : "flex"
            } pointer-events-none absolute bottom-[78px] sm:bottom-24 left-3 right-3 sm:right-auto sm:w-80 z-30 flex-col gap-2`}
          >
            {chatPopups.map((p) => {
              const bigEmoji = isEmojiOnly(p.text);
              const isReplying = replyingPopupId === p.id;
              const firstName = p.sender.split(" ")[0] || p.sender;

              const submitReply = (e: React.FormEvent) => {
                e.preventDefault();
                const body = popupReplyText.trim();
                if (!body) return;
                sendChatMessage(undefined, `@${firstName} ${body}`);
                setPopupReplyText("");
                setReplyingPopupId(null);
                dismissChatPopup(p.id);
                toast({ title: `Replied to ${firstName}`, description: body });
              };

              const sendQuickEmojiReply = (emoji: string) => {
                sendChatMessage(undefined, `@${firstName} ${emoji}`);
                sendEmojiReaction(emoji);
                dismissChatPopup(p.id);
                toast({ title: `Replied to ${firstName} ${emoji}` });
              };

              return (
                <div
                  key={p.id}
                  className="pointer-events-auto surface-glass border border-white/15 rounded-2xl px-3.5 py-2.5 shadow-2xl space-y-2 animate-in fade-in slide-in-from-bottom-2 duration-200"
                >
                  <div className="flex items-start gap-2.5">
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5 ${avatarColorFor(
                        p.sender
                      )}`}
                    >
                      {p.sender[0]?.toUpperCase()}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowReactionBar(false);
                        setShowMobileMore(false);
                        setSideTab("chat");
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-teal-300 truncate">
                          {p.sender}
                        </span>
                        {p.time && (
                          <span className="text-[10px] text-slate-400 shrink-0">{p.time}</span>
                        )}
                      </div>
                      <p
                        className={`mt-0.5 text-slate-100 leading-snug break-words line-clamp-2 ${
                          bigEmoji ? "text-2xl" : "text-xs sm:text-sm"
                        }`}
                      >
                        {p.text}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => dismissChatPopup(p.id)}
                      aria-label="Dismiss message preview"
                      className="w-6 h-6 rounded-full hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Quick reply actions right over video */}
                  {isReplying ? (
                    <form onSubmit={submitReply} className="flex items-center gap-1.5 pt-0.5">
                      <Input
                        autoFocus
                        value={popupReplyText}
                        onChange={(e) => setPopupReplyText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            setReplyingPopupId(null);
                            setPopupReplyText("");
                          }
                        }}
                        placeholder={`Reply to ${firstName}...`}
                        className="h-9 text-xs bg-black/40 border-white/15 rounded-xl text-white placeholder:text-slate-400 focus-visible:ring-teal-500/60"
                      />
                      <Button
                        type="submit"
                        size="icon"
                        disabled={!popupReplyText.trim()}
                        aria-label="Send quick reply"
                        className="h-9 w-9 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 shrink-0 cursor-pointer disabled:opacity-40"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </Button>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between gap-1.5 pl-9 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          pausePopupTimer(p.id);
                          setPopupReplyText("");
                          setReplyingPopupId(p.id);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-500/15 hover:bg-teal-500/25 border border-teal-400/30 text-[11px] font-semibold text-teal-200 transition-colors cursor-pointer"
                      >
                        <CornerUpLeft className="w-3 h-3" />
                        Reply
                      </button>

                      <div className="flex items-center gap-1">
                        {["👍", "❤️", "😂"].map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => sendQuickEmojiReply(emoji)}
                            aria-label={`Reply with ${emoji}`}
                            className="w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/[0.14] active:scale-90 transition-all flex items-center justify-center text-sm cursor-pointer"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Video Stage */}
        <div className="flex-1 overflow-hidden p-3 sm:p-5 flex items-center justify-center relative">
          {spotlightStream ? (
            <div className="w-full h-full flex flex-col lg:flex-row gap-3">
              {isScreenSharing ? (
                <SpotlightVideo
                  stream={screenStream}
                  label={spotlightLabel}
                  videoRef={localScreenRef}
                />
              ) : (
                <SpotlightVideo
                  stream={activeSpotlight ? remoteScreenStreams[activeSpotlight] ?? null : null}
                  label={spotlightLabel}
                />
              )}
              <div className="lg:w-52 flex lg:flex-col gap-3 overflow-auto shrink-0">
                <LocalTile
                  videoRef={localVideoRef}
                  hasStream={Boolean(localStream && !isVideoOff)}
                  name={displayName}
                  avatarUrl={authUser?.avatarUrl || undefined}
                  isMuted={isMuted}
                  isHandRaised={isHandRaised}
                  filterCss={activeFilterCss}
                  compact
                />
                {participantEntries.map(([id, p]) =>
                  remoteStreams[id] ? (
                    <div key={id} className="aspect-video w-40 lg:w-full shrink-0">
                      <RemoteVideo
                        stream={remoteStreams[id]}
                        name={p.name}
                        isMuted={p.audioEnabled === false}
                        isHandRaised={p.isHandRaised}
                      />
                    </div>
                  ) : (
                    <AvatarTile key={id} participant={p} compact />
                  )
                )}
              </div>
            </div>
          ) : (
            <div
              className={`w-full h-full max-w-6xl mx-auto grid gap-3 sm:gap-4 content-center ${
                participantCount === 1
                  ? "grid-cols-1 max-w-3xl"
                  : participantCount === 2
                  ? "grid-cols-1 md:grid-cols-2"
                  : participantCount <= 4
                  ? "grid-cols-1 sm:grid-cols-2"
                  : "grid-cols-2 lg:grid-cols-3"
              }`}
            >
              <LocalTile
                videoRef={localVideoRef}
                hasStream={Boolean(localStream && !isVideoOff)}
                name={displayName}
                avatarUrl={authUser?.avatarUrl || undefined}
                isMuted={isMuted}
                isHandRaised={isHandRaised}
                filterCss={activeFilterCss}
              />

              {participantEntries.map(([id, p], idx) => {
                const centerOddLast =
                  participantCount === 3 && idx === participantEntries.length - 1;
                const wrapperClass = centerOddLast
                  ? "sm:col-span-2 sm:w-1/2 sm:mx-auto w-full"
                  : "w-full";
                return remoteStreams[id] ? (
                  <div key={id} className={`relative aspect-video ${wrapperClass}`}>
                    <RemoteVideo
                      stream={remoteStreams[id]}
                      name={p.name}
                      isMuted={p.audioEnabled === false}
                      isHandRaised={p.isHandRaised}
                    />
                  </div>
                ) : (
                  <div key={id} className={wrapperClass}>
                    <AvatarTile participant={p} />
                  </div>
                );
              })}
            </div>
          )}

          {participantCount === 1 && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 hidden sm:flex items-center gap-2.5 bg-slate-900/90 backdrop-blur-xl border border-white/10 rounded-full px-4 py-2 text-xs text-slate-300 shadow-xl whitespace-nowrap">
              <UserPlus className="w-3.5 h-3.5 text-teal-400 shrink-0" />
              <span>
                {isFirebaseAuth
                  ? "Share invite link so anyone can join this live video room!"
                  : "Open invite link in another tab to test live chat & emojis!"}
              </span>
              <button
                type="button"
                onClick={toggleSamplePreview}
                className="text-teal-400 hover:text-teal-300 font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Preview grid
              </button>
            </div>
          )}
        </div>

        {/* Bottom Floating Control Dock */}
        <footer className="pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 px-2.5 sm:px-6 flex items-center justify-center relative z-20 shrink-0">
          {showReactionBar && (
            <div className="absolute bottom-[74px] sm:bottom-20 left-1/2 -translate-x-1/2 surface-glass border border-white/12 rounded-2xl sm:rounded-full px-2.5 py-2 grid grid-cols-4 sm:flex items-center gap-1 shadow-2xl">
              {QUICK_REACTIONS.map((r) => (
                <button
                  key={r.emoji}
                  type="button"
                  onClick={() => {
                    sendEmojiReaction(r.emoji);
                    if (window.innerWidth < 640) setShowReactionBar(false);
                  }}
                  title={r.label}
                  className="w-11 h-11 sm:w-10 sm:h-10 rounded-full hover:bg-white/[0.12] hover:scale-125 active:scale-95 transition-all flex items-center justify-center text-2xl cursor-pointer"
                >
                  {r.emoji}
                </button>
              ))}
            </div>
          )}

          {/* Camera Filters & Low-Bandwidth Speed Settings Popover */}
          {showVideoSettings && (
            <>
              <div
                className="fixed inset-0 z-30 bg-black/35 sm:bg-transparent"
                onClick={() => setShowVideoSettings(false)}
              />
              <div className="absolute bottom-[74px] sm:bottom-20 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-40">
                <VideoSettingsPanel
                  key={settingsTab}
                  qualityId={qualityId}
                  onChangeQuality={(id) => void handleQualityChange(id)}
                  filterId={filterId}
                  onChangeFilter={handleFilterChange}
                  adjustments={filterAdj}
                  onChangeAdjustments={handleAdjustmentsChange}
                  defaultTab={settingsTab}
                  onClose={() => setShowVideoSettings(false)}
                />
              </div>
            </>
          )}

          {/* Mobile "More" Controls Popover */}
          {showMobileMore && (
            <>
              <div
                className="fixed inset-0 z-30 sm:hidden bg-black/40"
                onClick={() => setShowMobileMore(false)}
              />
              <div className="sm:hidden absolute bottom-[74px] left-3 right-3 z-40 surface-glass border border-white/12 rounded-2xl p-3 shadow-2xl space-y-2">
                <div className="grid grid-cols-2 gap-2 pb-2 border-b border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileMore(false);
                      setSettingsTab("filters");
                      setShowVideoSettings(true);
                    }}
                    className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-teal-500/15 border border-teal-400/35 text-xs font-semibold text-teal-200 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    Filters
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileMore(false);
                      setSettingsTab("speed");
                      setShowVideoSettings(true);
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                      qualityId === "datasaver" || qualityId === "audio"
                        ? "bg-amber-500/15 border-amber-400/35 text-amber-200"
                        : "bg-white/[0.05] border-white/10 text-slate-200"
                    }`}
                  >
                    <Wifi className="w-4 h-4" />
                    {qualityPreset.shortLabel}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <MobileMoreItem
                    active={isHandRaised}
                    activeClass="bg-amber-400/20 text-amber-200 border-amber-400/40"
                    onClick={() => {
                      toggleHandRaise();
                      setShowMobileMore(false);
                    }}
                    icon={<Hand className="w-5 h-5" />}
                    label={isHandRaised ? "Lower Hand" : "Raise Hand"}
                  />
                  <MobileMoreItem
                    active={sideTab === "people"}
                    activeClass="bg-teal-500/20 text-teal-200 border-teal-400/40"
                    onClick={() => {
                      setSideTab("people");
                      setShowMobileMore(false);
                    }}
                    icon={<Users className="w-5 h-5" />}
                    label={`People (${participantCount})`}
                  />
                  <MobileMoreItem
                    active={sideTab === "notes"}
                    activeClass="bg-teal-500/20 text-teal-200 border-teal-400/40"
                    onClick={() => {
                      setSideTab("notes");
                      setShowMobileMore(false);
                    }}
                    icon={<FileText className="w-5 h-5" />}
                    label="Notes"
                  />
                  <MobileMoreItem
                    active={isScreenSharing}
                    activeClass="bg-teal-500/20 text-teal-200 border-teal-400/40"
                    onClick={() => {
                      void toggleScreenShare();
                      setShowMobileMore(false);
                    }}
                    icon={isScreenSharing ? <MonitorX className="w-5 h-5" /> : <MonitorUp className="w-5 h-5" />}
                    label={isScreenSharing ? "Stop Share" : "Share"}
                  />
                  <MobileMoreItem
                    active={isRecording}
                    activeClass="bg-red-500/25 text-red-200 border-red-400/40"
                    onClick={() => {
                      if (isRecording) stopRecording();
                      else startRecording();
                      setShowMobileMore(false);
                    }}
                    icon={
                      isRecording ? (
                        <Square className="w-4 h-4 fill-current text-red-400" />
                      ) : (
                        <Circle className="w-4 h-4 text-red-400 fill-red-400" />
                      )
                    }
                    label={isRecording ? "Stop Rec" : "Record"}
                  />
                  <MobileMoreItem
                    active={linkCopied}
                    activeClass="bg-emerald-500/20 text-emerald-200 border-emerald-400/40"
                    onClick={() => {
                      copyMeetingLink();
                      setShowMobileMore(false);
                    }}
                    icon={linkCopied ? <Check className="w-5 h-5" /> : <Link2 className="w-5 h-5" />}
                    label={linkCopied ? "Copied!" : "Invite"}
                  />
                </div>
              </div>
            </>
          )}

          {/* Compact Mobile Dock (no horizontal scroll, Leave always visible!) */}
          <div className="sm:hidden surface-glass rounded-full border border-white/10 px-2 py-2 flex items-center justify-between gap-1.5 w-full max-w-md shadow-2xl">
            <DockButton
              onClick={toggleMute}
              active={!isMuted}
              activeClass="bg-white/[0.09] text-slate-100"
              inactiveClass="bg-red-500/90 text-white"
              title={isMuted ? "Unmute" : "Mute"}
            >
              {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </DockButton>

            <DockButton
              onClick={toggleVideo}
              active={!isVideoOff}
              activeClass="bg-white/[0.09] text-slate-100"
              inactiveClass="bg-red-500/90 text-white"
              title={isVideoOff ? "Turn on camera" : "Turn off camera"}
            >
              {isVideoOff ? <VideoOff className="w-4 h-4" /> : <VideoIcon className="w-4 h-4" />}
            </DockButton>

            <DockButton
              onClick={() => {
                setShowMobileMore(false);
                setShowVideoSettings(false);
                setShowReactionBar((v) => !v);
              }}
              active={showReactionBar}
              activeClass="bg-amber-400 text-slate-950"
              inactiveClass="bg-white/[0.09] text-slate-100"
              title="Emoji reaction"
            >
              <Smile className="w-4 h-4" />
            </DockButton>

            <DockButton
              onClick={() => {
                setShowReactionBar(false);
                setShowMobileMore(false);
                setShowVideoSettings(false);
                setSideTab("chat");
              }}
              active={sideTab === "chat"}
              activeClass="bg-teal-500/25 text-teal-300 ring-1 ring-teal-400/40"
              inactiveClass="bg-white/[0.09] text-slate-100"
              title="Chat"
              badge={unreadCount > 0 ? unreadCount : undefined}
              badgeColor="bg-teal-400 text-slate-950"
            >
              <MessageSquare className="w-4 h-4" />
            </DockButton>

            <DockButton
              onClick={() => {
                setShowReactionBar(false);
                setShowVideoSettings(false);
                setShowMobileMore((v) => !v);
              }}
              active={showMobileMore}
              activeClass="bg-teal-500/25 text-teal-300 ring-1 ring-teal-400/40"
              inactiveClass="bg-white/[0.09] text-slate-100"
              title="More controls"
              badge={raisedHandCount > 0 ? raisedHandCount : undefined}
              badgeColor="bg-amber-400 text-slate-950"
            >
              <MoreVertical className="w-4 h-4" />
            </DockButton>

            <Button
              onClick={leaveMeeting}
              aria-label="Leave meeting"
              className="rounded-full h-10 px-3.5 bg-red-600 hover:bg-red-500 active:scale-95 text-white font-semibold text-xs cursor-pointer shrink-0 shadow-lg shadow-red-950/50"
            >
              <PhoneOff className="w-4 h-4 mr-1" />
              Leave
            </Button>
          </div>

          {/* Full Desktop Dock */}
          <div className="hidden sm:flex surface-glass rounded-full border border-white/10 px-4 py-2 items-center gap-2.5 shadow-2xl max-w-full">
            <DockButton
              onClick={toggleMute}
              active={!isMuted}
              activeClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              inactiveClass="bg-red-500/90 hover:bg-red-500 text-white"
              title={isMuted ? "Unmute (M)" : "Mute (M)"}
            >
              {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </DockButton>

            <DockButton
              onClick={toggleVideo}
              active={!isVideoOff}
              activeClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              inactiveClass="bg-red-500/90 hover:bg-red-500 text-white"
              title={isVideoOff ? "Turn on camera (V)" : "Turn off camera (V)"}
            >
              {isVideoOff ? <VideoOff className="w-5 h-5" /> : <VideoIcon className="w-5 h-5" />}
            </DockButton>

            <DockButton
              onClick={() => {
                setShowReactionBar(false);
                if (showVideoSettings && settingsTab === "filters") {
                  setShowVideoSettings(false);
                } else {
                  setSettingsTab("filters");
                  setShowVideoSettings(true);
                }
              }}
              active={showVideoSettings}
              activeClass="bg-teal-500 text-slate-950"
              inactiveClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              title="Camera filters & speed settings"
            >
              <SlidersHorizontal className="w-5 h-5" />
            </DockButton>

            <div className="w-px h-6 bg-white/10 mx-0.5" />

            <DockButton
              onClick={() => void toggleScreenShare()}
              active={isScreenSharing}
              activeClass="bg-teal-500 text-slate-950"
              inactiveClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              title={isScreenSharing ? "Stop sharing" : "Share screen"}
            >
              {isScreenSharing ? <MonitorX className="w-5 h-5" /> : <MonitorUp className="w-5 h-5" />}
            </DockButton>

            <DockButton
              onClick={() => {
                setShowVideoSettings(false);
                setShowReactionBar((v) => !v);
              }}
              active={showReactionBar}
              activeClass="bg-amber-400 text-slate-950"
              inactiveClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              title="Send emoji reaction (R)"
            >
              <Smile className="w-5 h-5" />
            </DockButton>

            <DockButton
              onClick={toggleHandRaise}
              active={isHandRaised}
              activeClass="bg-amber-400 text-slate-950"
              inactiveClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              title={isHandRaised ? "Lower hand (H)" : "Raise hand (H)"}
            >
              <Hand className="w-5 h-5" />
            </DockButton>

            <DockButton
              onClick={isRecording ? stopRecording : startRecording}
              active={isRecording}
              activeClass="bg-red-600 text-white animate-pulse"
              inactiveClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              title={isRecording ? "Stop recording" : "Record meeting"}
            >
              {isRecording ? <Square className="w-4 h-4 fill-current" /> : <Circle className="w-4 h-4 text-red-400 fill-red-400" />}
            </DockButton>

            <div className="w-px h-6 bg-white/10 mx-0.5" />

            <DockButton
              onClick={() => setSideTab((cur) => (cur === "people" ? null : "people"))}
              active={sideTab === "people"}
              activeClass="bg-teal-500/25 text-teal-300 ring-1 ring-teal-400/40"
              inactiveClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              title="Participants"
              badge={raisedHandCount > 0 ? raisedHandCount : undefined}
              badgeColor="bg-amber-400 text-slate-950"
            >
              <Users className="w-5 h-5" />
            </DockButton>

            <DockButton
              onClick={() => setSideTab((cur) => (cur === "chat" ? null : "chat"))}
              active={sideTab === "chat"}
              activeClass="bg-teal-500/25 text-teal-300 ring-1 ring-teal-400/40"
              inactiveClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              title="Meeting chat (C)"
              badge={unreadCount > 0 ? unreadCount : undefined}
              badgeColor="bg-teal-400 text-slate-950"
            >
              <MessageSquare className="w-5 h-5" />
            </DockButton>

            <DockButton
              onClick={() => setSideTab((cur) => (cur === "notes" ? null : "notes"))}
              active={sideTab === "notes"}
              activeClass="bg-teal-500/25 text-teal-300 ring-1 ring-teal-400/40"
              inactiveClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              title="Meeting notes"
            >
              <FileText className="w-5 h-5" />
            </DockButton>

            <Button
              onClick={leaveMeeting}
              className="rounded-full h-11 px-5 bg-red-600 hover:bg-red-500 text-white font-semibold text-sm ml-1 cursor-pointer shrink-0"
            >
              <PhoneOff className="w-4 h-4 mr-1.5" />
              Leave
            </Button>
          </div>
        </footer>
      </div>

      {/* Side Drawer */}
      {sideTab && (
        <aside className="fixed inset-0 h-[100dvh] sm:h-auto sm:static sm:w-[340px] lg:w-[360px] bg-[#0E141C] border-l border-white/[0.08] flex flex-col z-40 shrink-0">
          <div className="h-14 px-3 border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1 bg-white/[0.04] p-1 rounded-xl">
              <SideTabBtn
                active={sideTab === "chat"}
                onClick={() => setSideTab("chat")}
                label="Chat"
                count={unreadCount > 0 ? unreadCount : undefined}
              />
              <SideTabBtn
                active={sideTab === "people"}
                onClick={() => setSideTab("people")}
                label="People"
                count={participantCount}
              />
              <SideTabBtn
                active={sideTab === "notes"}
                onClick={() => setSideTab("notes")}
                label="Notes"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={leaveMeeting}
                className="sm:hidden h-8 px-2.5 rounded-full bg-red-600/90 hover:bg-red-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                aria-label="Leave meeting"
              >
                <PhoneOff className="w-3 h-3" />
                Leave
              </button>
              <button
                type="button"
                onClick={() => setSideTab(null)}
                className="w-8 h-8 rounded-lg hover:bg-white/[0.07] flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {sideTab === "chat" && (
            <>
              <div className="px-4 py-2 border-b border-white/[0.05] flex items-center justify-between text-[11px] text-slate-500">
                <span>Messages &amp; emoji reactions</span>
                <button
                  type="button"
                  onClick={copyTranscript}
                  className="inline-flex items-center gap-1 hover:text-teal-400 transition-colors cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  Copy
                </button>
              </div>

              <ScrollArea className="flex-1 px-3.5 py-3">
                <div className="space-y-3.5">
                  {messages.map((msg) => {
                    const isSelf = msg.senderId === myIdRef.current;
                    const isSystem = msg.senderId === "system";
                    const bigEmoji = isEmojiOnly(msg.text);
                    const reactionEntries = Object.entries(msg.reactions || {}).filter(
                      ([, users]) => users.length > 0
                    );

                    if (isSystem) {
                      return (
                        <div
                          key={msg.id}
                          className="rounded-xl bg-teal-500/10 border border-teal-500/20 px-3 py-2 text-xs text-teal-200/90 leading-relaxed text-center"
                        >
                          {msg.text}
                        </div>
                      );
                    }

                    return (
                      <div
                        key={msg.id}
                        className={`group flex flex-col ${isSelf ? "items-end" : "items-start"}`}
                      >
                        <div className="flex items-center gap-1.5 mb-1 px-0.5">
                          {!isSelf && (
                            <span
                              className={`w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center ${avatarColorFor(
                                msg.sender
                              )}`}
                            >
                              {msg.sender[0]?.toUpperCase()}
                            </span>
                          )}
                          <span className="text-[11px] font-medium text-slate-300">
                            {isSelf ? "You" : msg.sender}
                          </span>
                          <span className="text-[10px] text-slate-500">{msg.time}</span>
                        </div>

                        <div className="relative max-w-[86%]">
                          <div
                            className={`rounded-2xl px-3.5 py-2 text-sm leading-relaxed break-words ${
                              bigEmoji
                                ? "bg-transparent px-1 py-0 text-3xl"
                                : isSelf
                                ? "bg-teal-500 text-slate-950 font-medium rounded-tr-sm"
                                : "bg-white/[0.07] text-slate-100 rounded-tl-sm border border-white/[0.05]"
                            }`}
                          >
                            {msg.text}
                          </div>

                          <div
                            className={`opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute -top-7 ${
                              isSelf ? "right-0" : "left-0"
                            } flex items-center gap-0.5 bg-[#161E29] border border-white/12 rounded-full px-1.5 py-0.5 shadow-xl z-10`}
                          >
                            {MESSAGE_REACTIONS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => handleToggleMessageReaction(msg.id, emoji)}
                                className="w-6 h-6 rounded-full hover:bg-white/10 hover:scale-125 transition-all flex items-center justify-center text-xs cursor-pointer"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        </div>

                        {reactionEntries.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {reactionEntries.map(([emoji, users]) => {
                              const reacted = users.includes(myIdRef.current);
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => handleToggleMessageReaction(msg.id, emoji)}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border transition-colors cursor-pointer ${
                                    reacted
                                      ? "bg-teal-500/20 border-teal-400/40 text-teal-200"
                                      : "bg-white/[0.05] border-white/10 text-slate-300 hover:bg-white/[0.1]"
                                  }`}
                                >
                                  <span>{emoji}</span>
                                  <span className="font-mono text-[10px]">{users.length}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div ref={chatEndRef} />
                </div>
              </ScrollArea>

              <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-white/[0.07] bg-[#0B1016] space-y-2 relative">
                {showEmojiPicker && (
                  <div className="absolute bottom-[104px] left-3 right-3 sm:left-auto sm:right-3 z-50">
                    <EmojiPickerPanel
                      className="w-full sm:w-72"
                      onSelect={(emoji) => setChatMessage((prev) => `${prev}${emoji}`)}
                    />
                  </div>
                )}

                <div className="flex items-center justify-between gap-1 px-0.5">
                  {["👍", "❤️", "😂", "👏", "🎉", "🔥", "🚀"].map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => sendChatMessage(undefined, emoji)}
                      title={`Send ${emoji}`}
                      className="flex-1 h-8 rounded-lg bg-white/[0.03] hover:bg-white/[0.1] hover:scale-110 active:scale-95 transition-all flex items-center justify-center text-base cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>

                <form onSubmit={(e) => sendChatMessage(e)} className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Input
                      id="room-chat-input"
                      value={chatMessage}
                      onChange={(e) => setChatMessage(e.target.value)}
                      placeholder="Write a message..."
                      className="pr-10 h-10 bg-white/[0.05] border-white/10 rounded-xl text-sm text-white placeholder:text-slate-500 focus-visible:ring-teal-500/60"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEmojiPicker((v) => !v)}
                      title="Open emoji picker"
                      className={`absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                        showEmojiPicker
                          ? "bg-teal-500/20 text-teal-300"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      <Smile className="w-4 h-4" />
                    </button>
                  </div>
                  <Button
                    id="room-chat-send"
                    type="submit"
                    size="icon"
                    className="h-10 w-10 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </Button>
                </form>
              </div>
            </>
          )}

          {sideTab === "people" && (
            <div className="flex-1 flex flex-col">
              <div className="p-3.5 border-b border-white/[0.06]">
                <Button
                  onClick={copyMeetingLink}
                  variant="outline"
                  className="w-full h-9 rounded-xl text-xs border-white/12 bg-white/[0.04] hover:bg-white/[0.08] cursor-pointer"
                >
                  {linkCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-400" />
                      Copied invite link
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-3.5 h-3.5 mr-1.5 text-teal-400" />
                      Invite people to this room
                    </>
                  )}
                </Button>
              </div>
              <ScrollArea className="flex-1 p-3.5">
                <div className="space-y-2">
                  <div
                    className={`flex items-center gap-3 p-2.5 rounded-xl border ${
                      isHandRaised
                        ? "bg-amber-500/10 border-amber-400/30"
                        : "bg-white/[0.04] border-white/[0.05]"
                    }`}
                  >
                    {authUser?.avatarUrl ? (
                      <img
                        src={authUser.avatarUrl}
                        alt={displayName}
                        className="w-9 h-9 rounded-full object-cover shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${avatarColorFor(
                          displayName
                        )}`}
                      >
                        {displayName[0]?.toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-100 truncate">
                        {displayName} <span className="text-slate-500 text-xs">(You)</span>
                      </p>
                      <p className="text-[11px] text-teal-400">Host</p>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-400">
                      {isHandRaised && <span className="text-sm">✋</span>}
                      {isMuted ? (
                        <MicOff className="w-3.5 h-3.5 text-red-400" />
                      ) : (
                        <Mic className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                      {isVideoOff ? (
                        <VideoOff className="w-3.5 h-3.5 text-red-400" />
                      ) : (
                        <VideoIcon className="w-3.5 h-3.5 text-slate-300" />
                      )}
                    </div>
                  </div>

                  {participantEntries.map(([id, p]) => (
                    <div
                      key={id}
                      className={`flex items-center gap-3 p-2.5 rounded-xl border ${
                        p.isHandRaised
                          ? "bg-amber-500/10 border-amber-400/30"
                          : "bg-white/[0.03] border-white/[0.05]"
                      }`}
                    >
                      {p.avatarUrl ? (
                        <img
                          src={p.avatarUrl}
                          alt={p.name}
                          className="w-9 h-9 rounded-full object-cover object-top shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${avatarColorFor(
                            p.name
                          )}`}
                        >
                          {p.name[0]?.toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-100 truncate">{p.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {p.isScreenSharing
                            ? "Presenting screen"
                            : p.isSample
                            ? "Sample preview guest"
                            : "Connected"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {p.isHandRaised && <span className="text-sm">✋</span>}
                        {p.audioEnabled === false ? (
                          <MicOff className="w-3.5 h-3.5 text-red-400" />
                        ) : (
                          <Mic className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </div>
          )}

          {sideTab === "notes" && (
            <div className="flex-1 flex flex-col p-4 gap-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  {notesSaved
                    ? "Saved automatically"
                    : isFirebaseAuth
                    ? "Shared room notes (live)"
                    : "Scratchpad (local)"}
                </span>
                <button
                  type="button"
                  onClick={downloadNotes}
                  disabled={!notes.trim()}
                  className="inline-flex items-center gap-1 text-teal-400 hover:text-teal-300 disabled:opacity-40 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export
                </button>
              </div>
              <textarea
                value={notes}
                onChange={(e) => handleNotesChange(e.target.value)}
                placeholder="Write agenda items, key decisions, action items..."
                className="flex-1 w-full rounded-xl bg-white/[0.04] border border-white/10 p-3.5 text-sm text-slate-100 placeholder:text-slate-500 resize-none focus:outline-none focus:border-teal-500/50 leading-relaxed"
              />
            </div>
          )}
        </aside>
      )}
    </div>
  );
}

function LocalTile({
  videoRef,
  hasStream,
  name,
  avatarUrl,
  isMuted,
  isHandRaised,
  compact = false,
  filterCss = "none",
}: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  hasStream: boolean;
  name: string;
  avatarUrl?: string;
  isMuted: boolean;
  isHandRaised: boolean;
  compact?: boolean;
  filterCss?: string;
}) {
  return (
    <div
      className={`relative bg-slate-900 rounded-2xl overflow-hidden border border-white/10 shadow-2xl aspect-video ${
        compact ? "w-40 lg:w-full shrink-0" : "w-full"
      }`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        style={filterCss !== "none" ? { filter: filterCss } : undefined}
        className={`w-full h-full object-cover scale-x-[-1] ${hasStream ? "block" : "hidden"}`}
      />
      {!hasStream && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-slate-800/70 via-slate-900 to-slate-950 gap-2">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={name}
              className={`${compact ? "w-11 h-11" : "w-20 h-20"} rounded-full object-cover border-2 border-teal-400/40 shadow-xl`}
              referrerPolicy="no-referrer"
            />
          ) : (
            <div
              className={`${
                compact ? "w-11 h-11 text-lg" : "w-20 h-20 text-3xl"
              } rounded-full flex items-center justify-center font-display font-bold shadow-xl ${avatarColorFor(
                name
              )}`}
            >
              {(name || "Y")[0]?.toUpperCase()}
            </div>
          )}
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/70 to-transparent pointer-events-none" />
      <div className="absolute bottom-2.5 left-2.5 bg-black/60 px-2.5 py-1 rounded-lg text-xs font-medium backdrop-blur-md flex items-center gap-1.5">
        {isMuted && <MicOff className="w-3 h-3 text-red-400" />}
        <span>{name} (You)</span>
      </div>
      {isHandRaised && <HandBadge />}
    </div>
  );
}

function AvatarTile({
  participant,
  compact = false,
}: {
  participant: Participant;
  compact?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(participant.avatarUrl && !imgFailed);

  return (
    <div
      className={`relative bg-slate-900 rounded-2xl overflow-hidden border ${
        showImage ? "border-teal-400/35 speaking-ring" : "border-white/10"
      } shadow-2xl aspect-video flex items-center justify-center ${
        compact ? "w-40 lg:w-full shrink-0" : "w-full"
      }`}
    >
      {showImage ? (
        <img
          src={participant.avatarUrl}
          alt={participant.name}
          onError={() => setImgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-top"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-slate-800/80 to-slate-950">
          <div
            className={`${
              compact ? "w-11 h-11 text-lg" : "w-20 h-20 text-3xl"
            } rounded-full flex items-center justify-center font-display font-bold shadow-xl ${avatarColorFor(
              participant.name
            )}`}
          >
            {participant.name[0]?.toUpperCase()}
          </div>
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/70 to-transparent pointer-events-none" />
      <div className="absolute bottom-2.5 left-2.5 bg-black/60 px-2.5 py-1 rounded-lg text-xs font-medium backdrop-blur-md flex items-center gap-1.5">
        {participant.audioEnabled === false ? (
          <MicOff className="w-3 h-3 text-red-400" />
        ) : showImage ? (
          <span className="flex items-end gap-[2px] h-3 w-3">
            <span className="w-[2.5px] bg-teal-400 rounded-full eq-bar-1" />
            <span className="w-[2.5px] bg-teal-400 rounded-full eq-bar-2" />
            <span className="w-[2.5px] bg-teal-400 rounded-full eq-bar-3" />
          </span>
        ) : null}
        <span>{participant.name}</span>
      </div>
      {participant.isHandRaised && <HandBadge />}
    </div>
  );
}

function DockButton({
  children,
  onClick,
  title,
  active,
  activeClass,
  inactiveClass,
  badge,
  badgeColor = "bg-teal-400 text-slate-950",
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  active: boolean;
  activeClass: string;
  inactiveClass: string;
  badge?: number;
  badgeColor?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`relative flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full transition-all shrink-0 cursor-pointer ${
        active ? activeClass : inactiveClass
      }`}
    >
      {children}
      {badge !== undefined && badge > 0 && (
        <span
          className={`absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center shadow ${badgeColor}`}
        >
          {badge > 9 ? "9+" : badge}
        </span>
      )}
    </button>
  );
}

function SideTabBtn({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
        active ? "bg-teal-500 text-slate-950 font-semibold" : "text-slate-400 hover:text-slate-100"
      }`}
    >
      {label}
      {count !== undefined && (
        <span
          className={`text-[10px] font-mono px-1.5 rounded-full ${
            active ? "bg-slate-950/20 text-slate-950" : "bg-white/[0.08] text-slate-300"
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );
}

function MobileMoreItem({
  icon,
  label,
  onClick,
  active,
  activeClass,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  active: boolean;
  activeClass: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-xl border text-[11px] font-medium transition-colors cursor-pointer ${
        active
          ? activeClass
          : "bg-white/[0.04] border-white/[0.08] text-slate-200 hover:bg-white/[0.08]"
      }`}
    >
      {icon}
      <span className="truncate max-w-full">{label}</span>
    </button>
  );
}
