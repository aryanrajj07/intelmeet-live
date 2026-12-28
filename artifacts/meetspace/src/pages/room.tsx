import { useEffect, useRef, useState, useCallback } from "react";
import { useRoute, useLocation } from "wouter";
import { useGetMe, getGetMeQueryKey } from "@workspace/api-client-react";
import { io, Socket } from "socket.io-client";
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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { BrandLogo } from "@/components/brand-logo";
import { EmojiPickerPanel } from "@/components/emoji-picker";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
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
  saveLocalRecording,
  saveRoomNotes,
} from "@/lib/demo-store";

interface PeerState {
  pc: RTCPeerConnection;
  cameraStream: MediaStream | null;
  screenStream: MediaStream | null;
  screenPc?: RTCPeerConnection;
}

interface ChatMsg {
  id: string;
  senderId: string;
  sender: string;
  text: string;
  time: string;
  reactions?: Record<string, string[]>; // emoji -> array of userIds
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

type SideTab = "chat" | "people" | "notes";

const STUN = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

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
  const roomCode = (params?.roomCode || "INTEL-ROOM").toUpperCase();
  const [, setLocation] = useLocation();
  const { user: authUser, isDemo, hasBackend, enterDemo, updateProfileName } = useAuth();
  const { toast } = useToast();
  const useApi = hasBackend && !isDemo;

  const { data: apiUser } = useGetMe({
    query: { queryKey: getGetMeQueryKey(), enabled: useApi },
  });

  const activeUser = useApi ? apiUser : authUser;
  const meetingMeta = findLocalMeeting(roomCode);
  const meetingTitle = meetingMeta?.title || "IntelMeet Video Room";

  // Pre-join lobby state
  const [hasJoined, setHasJoined] = useState(false);
  const [displayName, setDisplayName] = useState(activeUser?.name || "Guest Host");
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [previewSampleGuests, setPreviewSampleGuests] = useState(false);

  // Sync display name when user loads
  useEffect(() => {
    if (activeUser?.name && displayName === "Guest Host") {
      setDisplayName(activeUser.name);
    }
  }, [activeUser?.name, displayName]);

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

  // Side panel, chat, emojis, notes
  const [sideTab, setSideTab] = useState<SideTab | null>("chat");
  const [unreadCount, setUnreadCount] = useState(0);
  const [messages, setMessages] = useState<ChatMsg[]>(() => [
    {
      id: "sys_welcome",
      senderId: "system",
      sender: "IntelMeet",
      text: `Welcome to ${roomCode}! Share this link to invite others, or open the same link in another tab to test live chat & emojis. 🎉`,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    },
  ]);
  const [chatMessage, setChatMessage] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showReactionBar, setShowReactionBar] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [participants, setParticipants] = useState<Record<string, Participant>>({});
  const [handNotifications, setHandNotifications] = useState<HandNotification[]>([]);
  const [linkCopied, setLinkCopied] = useState(false);
  const [notes, setNotes] = useState(() => getRoomNotes(roomCode));
  const [notesSaved, setNotesSaved] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const lobbyVideoRef = useRef<HTMLVideoElement>(null);
  const localScreenRef = useRef<HTMLVideoElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const peersRef = useRef<Record<string, PeerState>>({});
  const localStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const reactionIdRef = useRef(0);
  const notifCounterRef = useRef(0);
  const myIdRef = useRef<string>(
    activeUser?.id || `guest_${Math.random().toString(36).slice(2, 9)}`
  );

  useEffect(() => {
    if (activeUser?.id) myIdRef.current = activeUser.id;
  }, [activeUser?.id]);

  // Attach local camera stream to whichever video element is mounted
  useEffect(() => {
    localStreamRef.current = localStream;
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
    if (lobbyVideoRef.current && localStream) {
      lobbyVideoRef.current.srcObject = localStream;
    }
  }, [localStream, hasJoined, isScreenSharing]);

  // Request camera/mic gracefully on mount
  useEffect(() => {
    let active = true;
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError("Camera & mic unavailable in this browser — joined in avatar & chat mode.");
      setIsVideoOff(true);
      return;
    }

    navigator.mediaDevices
      .getUserMedia({ video: true, audio: true })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        setLocalStream(stream);
        setMediaError(null);
      })
      .catch(() => {
        // Fallback: try audio-only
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
            setMediaError("Camera & mic permission not granted — you can still chat and react with emojis!");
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

  // Scroll chat to newest message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sideTab]);

  // Clear unread when chat opens
  useEffect(() => {
    if (sideTab === "chat") setUnreadCount(0);
  }, [sideTab]);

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

  const toggleMessageReaction = useCallback(
    (msgId: string, emoji: string, actorId?: string, broadcast = true) => {
      const uid = actorId || myIdRef.current;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== msgId) return m;
          const nextReactions = { ...(m.reactions || {}) };
          const list = new Set(nextReactions[emoji] || []);
          if (list.has(uid)) {
            list.delete(uid);
          } else {
            list.add(uid);
          }
          if (list.size === 0) {
            delete nextReactions[emoji];
          } else {
            nextReactions[emoji] = Array.from(list);
          }
          return { ...m, reactions: nextReactions };
        })
      );

      if (broadcast) {
        channelRef.current?.postMessage({
          type: "message-reaction",
          msgId,
          emoji,
          userId: uid,
        });
        socketRef.current?.emit("message-reaction", {
          roomCode,
          msgId,
          emoji,
          userId: uid,
        });
      }
    },
    [roomCode]
  );

  // WebRTC Peer helpers
  const createCameraPeer = useCallback(
    (targetId: string, stream: MediaStream | null, initiator: boolean) => {
      const socket = socketRef.current;
      if (!socket) return;
      const pc = new RTCPeerConnection(STUN);
      if (!peersRef.current[targetId]) {
        peersRef.current[targetId] = { pc, cameraStream: null, screenStream: null };
      } else {
        peersRef.current[targetId].pc = pc;
      }

      if (stream) {
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      }

      pc.ontrack = (e) => {
        setRemoteStreams((prev) => ({ ...prev, [targetId]: e.streams[0] }));
      };

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          socket.emit("ice-candidate", { targetId, candidate: e.candidate, type: "camera" });
        }
      };

      if (initiator) {
        pc.createOffer().then((offer) => {
          pc.setLocalDescription(offer);
          socket.emit("offer", { targetId, offer, type: "camera" });
        });
      }
      return pc;
    },
    []
  );

  const createScreenPeer = useCallback(
    (targetId: string, stream: MediaStream, initiator: boolean) => {
      const socket = socketRef.current;
      if (!socket) return;
      const pc = new RTCPeerConnection(STUN);
      if (!peersRef.current[targetId]) {
        peersRef.current[targetId] = {
          pc: new RTCPeerConnection(STUN),
          cameraStream: null,
          screenStream: null,
          screenPc: pc,
        };
      } else {
        peersRef.current[targetId].screenPc = pc;
      }
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      pc.ontrack = (e) => {
        setRemoteScreenStreams((prev) => ({ ...prev, [targetId]: e.streams[0] }));
      };
      pc.onicecandidate = (e) => {
        if (e.candidate) {
          socket.emit("ice-candidate", { targetId, candidate: e.candidate, type: "screen" });
        }
      };
      if (initiator) {
        pc.createOffer().then((offer) => {
          pc.setLocalDescription(offer);
          socket.emit("offer", { targetId, offer, type: "screen" });
        });
      }
      return pc;
    },
    []
  );

  // Realtime connections once joined (BroadcastChannel always + Socket.IO when backend enabled)
  useEffect(() => {
    if (!hasJoined) return;
    const myId = myIdRef.current;
    const myName = displayName.trim() || "Guest";

    // Cross-tab realtime sync via BroadcastChannel (works with zero backend, even on GitHub Pages!)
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
          setMessages((prev) => [...prev, data.msg]);
          setSideTab((cur) => {
            if (cur !== "chat") setUnreadCount((n) => n + 1);
            return cur;
          });
        } else if (data.type === "emoji-reaction") {
          spawnFloatingReaction(data.emoji, data.userName || "Guest");
        } else if (data.type === "message-reaction") {
          toggleMessageReaction(data.msgId, data.emoji, data.userId, false);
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

    // Real Socket.IO + WebRTC when backend is configured
    let socket: Socket | null = null;
    if (useApi && import.meta.env.VITE_API_URL) {
      socket = io(import.meta.env.VITE_API_URL, {
        transports: ["websocket", "polling"],
      });
      socketRef.current = socket;

      socket.emit("join-room", { roomCode, userId: myId, userName: myName });

      socket.on("existing-users", (others: Array<{ userId: string; userName: string }>) => {
        setParticipants((prev) => {
          const next = { ...prev };
          others.forEach((u) => {
            next[u.userId] = { name: u.userName, audioEnabled: true, videoEnabled: true };
          });
          return next;
        });
      });

      socket.on("user-joined", ({ userId, userName }: { userId: string; userName: string }) => {
        setParticipants((prev) => ({
          ...prev,
          [userId]: { name: userName, audioEnabled: true, videoEnabled: true },
        }));
        createCameraPeer(userId, localStreamRef.current, true);
      });

      socket.on("user-left", ({ userId }: { userId: string }) => {
        peersRef.current[userId]?.pc.close();
        peersRef.current[userId]?.screenPc?.close();
        delete peersRef.current[userId];
        setRemoteStreams((prev) => {
          const n = { ...prev };
          delete n[userId];
          return n;
        });
        setRemoteScreenStreams((prev) => {
          const n = { ...prev };
          delete n[userId];
          return n;
        });
        setParticipants((prev) => {
          const n = { ...prev };
          delete n[userId];
          return n;
        });
      });

      socket.on(
        "offer",
        async ({
          senderId,
          offer,
          type,
        }: {
          senderId: string;
          offer: RTCSessionDescriptionInit;
          type: "camera" | "screen";
        }) => {
          if (type === "screen") {
            const pc = new RTCPeerConnection(STUN);
            if (!peersRef.current[senderId]) {
              peersRef.current[senderId] = {
                pc: new RTCPeerConnection(STUN),
                cameraStream: null,
                screenStream: null,
                screenPc: pc,
              };
            } else {
              peersRef.current[senderId].screenPc = pc;
            }
            pc.ontrack = (e) =>
              setRemoteScreenStreams((prev) => ({ ...prev, [senderId]: e.streams[0] }));
            pc.onicecandidate = (e) => {
              if (e.candidate) {
                socket?.emit("ice-candidate", {
                  targetId: senderId,
                  candidate: e.candidate,
                  type: "screen",
                });
              }
            };
            await pc.setRemoteDescription(new RTCSessionDescription(offer));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket?.emit("answer", { targetId: senderId, answer, type: "screen" });
          } else {
            const pc = createCameraPeer(senderId, localStreamRef.current, false);
            if (!pc) return;
            await pc.setRemoteDescription(new RTCSessionDescription(offer));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket?.emit("answer", { targetId: senderId, answer, type: "camera" });
          }
        }
      );

      socket.on(
        "answer",
        async ({
          senderId,
          answer,
          type,
        }: {
          senderId: string;
          answer: RTCSessionDescriptionInit;
          type: "camera" | "screen";
        }) => {
          const peer = peersRef.current[senderId];
          if (!peer) return;
          const pc = type === "screen" ? peer.screenPc : peer.pc;
          if (pc) await pc.setRemoteDescription(new RTCSessionDescription(answer));
        }
      );

      socket.on(
        "ice-candidate",
        async ({
          senderId,
          candidate,
          type,
        }: {
          senderId: string;
          candidate: RTCIceCandidateInit;
          type: "camera" | "screen";
        }) => {
          const peer = peersRef.current[senderId];
          if (!peer) return;
          const pc = type === "screen" ? peer.screenPc : peer.pc;
          if (pc) await pc.addIceCandidate(new RTCIceCandidate(candidate));
        }
      );

      socket.on("chat-message", (msg: ChatMsg) => {
        setMessages((prev) => [...prev, { ...msg, id: msg.id || `m_${Date.now()}` }]);
        setSideTab((cur) => {
          if (cur !== "chat") setUnreadCount((n) => n + 1);
          return cur;
        });
      });

      socket.on(
        "emoji-reaction",
        ({ emoji, userName }: { emoji: string; userName: string }) => {
          spawnFloatingReaction(emoji, userName || "Guest");
        }
      );

      socket.on(
        "message-reaction",
        ({ msgId, emoji, userId }: { msgId: string; emoji: string; userId: string }) => {
          toggleMessageReaction(msgId, emoji, userId, false);
        }
      );

      socket.on(
        "screen-share-started",
        ({ userId, userName }: { userId: string; userName: string }) => {
          setParticipants((prev) => ({
            ...prev,
            [userId]: { ...(prev[userId] || { name: userName }), isScreenSharing: true },
          }));
        }
      );

      socket.on("screen-share-stopped", ({ userId }: { userId: string }) => {
        setParticipants((prev) => ({
          ...prev,
          [userId]: { ...(prev[userId] || { name: "" }), isScreenSharing: false },
        }));
        setRemoteScreenStreams((prev) => {
          const n = { ...prev };
          delete n[userId];
          return n;
        });
      });

      socket.on("raise-hand", ({ userId, userName }: { userId: string; userName: string }) => {
        setParticipants((prev) => ({
          ...prev,
          [userId]: { ...(prev[userId] || { name: userName }), isHandRaised: true },
        }));
        pushHandNotice(userId, userName, true);
      });

      socket.on("lower-hand", ({ userId }: { userId: string }) => {
        setParticipants((prev) => {
          const name = prev[userId]?.name || "Someone";
          pushHandNotice(userId, name, false);
          return {
            ...prev,
            [userId]: { ...(prev[userId] || { name }), isHandRaised: false },
          };
        });
      });

      socket.on(
        "media-state",
        ({ userId, audio, video }: { userId: string; audio: boolean; video: boolean }) => {
          setParticipants((prev) => ({
            ...prev,
            [userId]: {
              ...(prev[userId] || { name: "Guest" }),
              audioEnabled: audio,
              videoEnabled: video,
            },
          }));
        }
      );
    }

    return () => {
      bc?.postMessage({ type: "leave", userId: myId });
      bc?.close();
      channelRef.current = null;
      if (socket) {
        socket.emit("leave-room", { roomCode, userId: myId });
        socket.disconnect();
        socketRef.current = null;
      }
      Object.values(peersRef.current).forEach((p) => {
        p.pc.close();
        p.screenPc?.close();
      });
      peersRef.current = {};
    };
  }, [
    hasJoined,
    roomCode,
    displayName,
    useApi,
    createCameraPeer,
    spawnFloatingReaction,
    pushHandNotice,
    toggleMessageReaction,
  ]);

  // Cleanup camera on unmount
  useEffect(() => {
    return () => {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const broadcastMediaState = useCallback(
    (audio: boolean, video: boolean) => {
      const payload = {
        type: "media-state",
        roomCode,
        userId: myIdRef.current,
        userName: displayName,
        audio,
        video,
      };
      channelRef.current?.postMessage(payload);
      socketRef.current?.emit("media-state", payload);
    },
    [roomCode, displayName]
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    const track = localStream?.getAudioTracks()[0];
    if (track) track.enabled = !nextMuted;
    setIsMuted(nextMuted);
    broadcastMediaState(!nextMuted, !isVideoOff);
  }, [isMuted, isVideoOff, localStream, broadcastMediaState]);

  const toggleVideo = useCallback(() => {
    const nextOff = !isVideoOff;
    const track = localStream?.getVideoTracks()[0];
    if (track) track.enabled = !nextOff;
    setIsVideoOff(nextOff);
    broadcastMediaState(!isMuted, !nextOff);
  }, [isMuted, isVideoOff, localStream, broadcastMediaState]);

  const sendEmojiReaction = useCallback(
    (emoji: string) => {
      const sender = displayName.trim() || "You";
      spawnFloatingReaction(emoji, sender);
      channelRef.current?.postMessage({
        type: "emoji-reaction",
        emoji,
        userId: myIdRef.current,
        userName: sender,
      });
      socketRef.current?.emit("emoji-reaction", {
        roomCode,
        emoji,
        userId: myIdRef.current,
        userName: sender,
      });
    },
    [roomCode, displayName, spawnFloatingReaction]
  );

  const toggleHandRaise = useCallback(() => {
    const next = !isHandRaised;
    const myId = myIdRef.current;
    const name = displayName.trim() || "You";
    setIsHandRaised(next);
    pushHandNotice(myId, name, next);
    if (next) {
      channelRef.current?.postMessage({ type: "raise-hand", userId: myId, userName: name });
      socketRef.current?.emit("raise-hand", { roomCode, userId: myId, userName: name });
    } else {
      channelRef.current?.postMessage({ type: "lower-hand", userId: myId, userName: name });
      socketRef.current?.emit("lower-hand", { roomCode, userId: myId });
    }
  }, [isHandRaised, roomCode, displayName, pushHandNotice]);

  const stopScreenShare = useCallback(async () => {
    screenStream?.getTracks().forEach((t) => t.stop());
    setScreenStream(null);
    setIsScreenSharing(false);
    socketRef.current?.emit("screen-share-stopped", { roomCode, userId: myIdRef.current });
    Object.values(peersRef.current).forEach((p) => {
      p.screenPc?.close();
      p.screenPc = undefined;
    });
  }, [screenStream, roomCode]);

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
      setIsScreenSharing(true);
      if (localScreenRef.current) localScreenRef.current.srcObject = display;
      socketRef.current?.emit("screen-share-started", {
        roomCode,
        userId: myIdRef.current,
        userName: displayName,
      });
      Object.keys(peersRef.current).forEach((targetId) => {
        createScreenPeer(targetId, display, true);
      });
      display.getVideoTracks()[0].addEventListener("ended", () => {
        stopScreenShare();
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
  }, [isScreenSharing, stopScreenShare, roomCode, displayName, createScreenPeer, toast]);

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
          meetingId: meetingMeta?.id || roomCode,
          meetingTitle,
          roomCode,
          duration: meetingTime,
          sizeBytes: blob.size,
          createdAt: new Date().toISOString(),
          mimeType: "video/webm",
        },
        blob
      );

      if (useApi && import.meta.env.VITE_API_URL) {
        const formData = new FormData();
        formData.append("recording", blob, `meeting-${Date.now()}.webm`);
        formData.append("meetingId", roomCode);
        formData.append("meetingTitle", meetingTitle);
        formData.append("duration", String(meetingTime));
        const token = localStorage.getItem("meetspace_token");
        fetch(`${import.meta.env.VITE_API_URL}/api/recordings/upload`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          body: formData,
        }).catch(() => {});
      }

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
    const msg: ChatMsg = {
      id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderId: myIdRef.current,
      sender: displayName.trim() || "You",
      text: content,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    setMessages((prev) => [...prev, msg]);
    channelRef.current?.postMessage({ type: "chat-message", userId: myIdRef.current, msg });
    socketRef.current?.emit("chat-message", { ...msg, roomCode });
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

  const handleJoinRoom = () => {
    const finalName = displayName.trim() || "Guest Host";
    if (!authUser) {
      enterDemo(finalName);
    } else if (finalName !== authUser.name && !useApi) {
      updateProfileName(finalName);
    }
    setHasJoined(true);
  };

  const leaveMeeting = () => {
    if (isRecording) stopRecording();
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStream?.getTracks().forEach((t) => t.stop());
    channelRef.current?.postMessage({ type: "leave", userId: myIdRef.current });
    socketRef.current?.emit("leave-room", { roomCode, userId: myIdRef.current });
    socketRef.current?.disconnect();
    setLocation(authUser ? "/dashboard" : "/");
  };

  // Keyboard shortcuts when inside room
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

  // Toggle sample guest tiles in solo demo mode so users can experience a multi-tile layout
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
      setMessages((prev) => [
        ...prev,
        {
          id: `sample_${Date.now()}`,
          senderId: "sample_maya",
          sender: "Maya Nair",
          text: "Hey! The audio and video grid look super sharp today 👋✨",
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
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

  // ── PRE-JOIN LOBBY (GREEN ROOM) ────────────────────────────────────
  if (!hasJoined) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col">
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
            {/* Video Preview */}
            <div className="lg:col-span-7 space-y-3">
              <div className="relative aspect-video rounded-2xl overflow-hidden bg-slate-900 border border-white/10 shadow-2xl">
                {localStream && !isVideoOff ? (
                  <video
                    ref={lobbyVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover scale-x-[-1]"
                  />
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-slate-900 to-slate-950">
                    <div
                      className={`w-20 h-20 rounded-full flex items-center justify-center text-3xl font-display font-bold shadow-xl ${avatarColorFor(
                        displayName
                      )}`}
                    >
                      {(displayName || "G")[0]?.toUpperCase()}
                    </div>
                    <p className="text-xs text-slate-400">
                      {mediaError || "Camera is turned off"}
                    </p>
                  </div>
                )}

                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2.5 bg-black/55 backdrop-blur-xl px-3 py-2 rounded-full border border-white/10">
                  <button
                    type="button"
                    onClick={toggleMute}
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      isMuted
                        ? "bg-red-500 text-white"
                        : "bg-white/12 text-white hover:bg-white/20"
                    }`}
                    title={isMuted ? "Unmute" : "Mute"}
                  >
                    {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={toggleVideo}
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      isVideoOff
                        ? "bg-red-500 text-white"
                        : "bg-white/12 text-white hover:bg-white/20"
                    }`}
                    title={isVideoOff ? "Turn on camera" : "Turn off camera"}
                  >
                    {isVideoOff ? (
                      <VideoOff className="w-4 h-4" />
                    ) : (
                      <VideoIcon className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 text-center">
                Tip: Shortcuts inside the room — <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06]">M</kbd> mute,{" "}
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06]">V</kbd> camera,{" "}
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06]">C</kbd> chat,{" "}
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06]">R</kbd> reactions
              </p>
            </div>

            {/* Join Card */}
            <div className="lg:col-span-5 surface-panel rounded-2xl border border-white/10 p-6 sm:p-7 space-y-5">
              <div>
                <p className="text-xs font-medium text-teal-400 uppercase tracking-wider mb-1">
                  Ready to join?
                </p>
                <h1 className="text-2xl font-bold text-slate-50">{meetingTitle}</h1>
                <p className="text-xs text-slate-400 mt-1">
                  Set your name and jump in — live chat, emojis, and reactions are ready.
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-300" htmlFor="lobby-name">
                  Your Display Name
                </label>
                <Input
                  id="lobby-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your name"
                  onKeyDown={(e) => e.key === "Enter" && handleJoinRoom()}
                  className="h-11 bg-white/[0.04] border-white/10 rounded-xl focus-visible:ring-teal-500/60"
                />
              </div>

              <Button
                id="join-meeting-now"
                onClick={handleJoinRoom}
                className="w-full h-12 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold text-base shadow-xl shadow-teal-950/50 cursor-pointer"
              >
                Join Meeting Now
              </Button>

              <button
                type="button"
                onClick={copyMeetingLink}
                className="w-full flex items-center justify-center gap-2 text-xs text-slate-400 hover:text-slate-100 py-1.5 transition-colors cursor-pointer"
              >
                {linkCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Invite link copied
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5" />
                    Copy invite link for others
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
    <div className="h-screen w-full bg-[#090D12] text-slate-100 flex overflow-hidden">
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
        {/* Top Bar */}
        <header className="h-14 px-4 sm:px-6 flex items-center justify-between border-b border-white/[0.06] bg-[#0B0F14]/90 backdrop-blur-md z-10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size="sm" showText={false} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold text-slate-100 truncate">{meetingTitle}</h1>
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

          <div className="flex items-center gap-2">
            {participantEntries.filter(([, p]) => !p.isSample).length === 0 && (
              <button
                type="button"
                onClick={toggleSamplePreview}
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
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
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all border cursor-pointer ${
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

        {/* Video Stage */}
        <div className="flex-1 overflow-hidden p-3 sm:p-5 flex items-center justify-center relative">
          {spotlightStream ? (
            /* Spotlight / Screen share view */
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
                  isMuted={isMuted}
                  isHandRaised={isHandRaised}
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
            /* Adaptive Video Grid */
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
                isMuted={isMuted}
                isHandRaised={isHandRaised}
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

          {/* Subtle solo helper pill */}
          {participantCount === 1 && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 hidden sm:flex items-center gap-2.5 bg-slate-900/90 backdrop-blur-xl border border-white/10 rounded-full px-4 py-2 text-xs text-slate-300 shadow-xl whitespace-nowrap">
              <UserPlus className="w-3.5 h-3.5 text-teal-400 shrink-0" />
              <span>Open invite link in another tab to test live chat &amp; emojis!</span>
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
        <footer className="pb-4 pt-2 px-3 sm:px-6 flex items-center justify-center relative z-20 shrink-0">
          {/* Reaction Picker Popover */}
          {showReactionBar && (
            <div className="absolute bottom-20 left-1/2 -translate-x-1/2 surface-glass border border-white/12 rounded-full px-2.5 py-2 flex items-center gap-1 shadow-2xl">
              {QUICK_REACTIONS.map((r) => (
                <button
                  key={r.emoji}
                  type="button"
                  onClick={() => sendEmojiReaction(r.emoji)}
                  title={r.label}
                  className="w-10 h-10 rounded-full hover:bg-white/[0.12] hover:scale-125 active:scale-95 transition-all flex items-center justify-center text-2xl cursor-pointer"
                >
                  {r.emoji}
                </button>
              ))}
            </div>
          )}

          <div className="surface-glass rounded-full border border-white/10 px-2.5 sm:px-4 py-2 flex items-center gap-1.5 sm:gap-2.5 shadow-2xl overflow-x-auto max-w-full">
            <DockButton
              onClick={toggleMute}
              active={!isMuted}
              activeClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              inactiveClass="bg-red-500/90 hover:bg-red-500 text-white"
              title={isMuted ? "Unmute (M)" : "Mute (M)"}
            >
              {isMuted ? <MicOff className="w-4 h-4 sm:w-5 sm:h-5" /> : <Mic className="w-4 h-4 sm:w-5 sm:h-5" />}
            </DockButton>

            <DockButton
              onClick={toggleVideo}
              active={!isVideoOff}
              activeClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              inactiveClass="bg-red-500/90 hover:bg-red-500 text-white"
              title={isVideoOff ? "Turn on camera (V)" : "Turn off camera (V)"}
            >
              {isVideoOff ? (
                <VideoOff className="w-4 h-4 sm:w-5 sm:h-5" />
              ) : (
                <VideoIcon className="w-4 h-4 sm:w-5 sm:h-5" />
              )}
            </DockButton>

            <div className="w-px h-6 bg-white/10 mx-0.5 hidden sm:block" />

            <DockButton
              onClick={toggleScreenShare}
              active={isScreenSharing}
              activeClass="bg-teal-500 text-slate-950"
              inactiveClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              title={isScreenSharing ? "Stop sharing" : "Share screen"}
            >
              {isScreenSharing ? (
                <MonitorX className="w-4 h-4 sm:w-5 sm:h-5" />
              ) : (
                <MonitorUp className="w-4 h-4 sm:w-5 sm:h-5" />
              )}
            </DockButton>

            <DockButton
              onClick={() => setShowReactionBar((v) => !v)}
              active={showReactionBar}
              activeClass="bg-amber-400 text-slate-950"
              inactiveClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              title="Send emoji reaction (R)"
            >
              <Smile className="w-4 h-4 sm:w-5 sm:h-5" />
            </DockButton>

            <DockButton
              onClick={toggleHandRaise}
              active={isHandRaised}
              activeClass="bg-amber-400 text-slate-950"
              inactiveClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              title={isHandRaised ? "Lower hand (H)" : "Raise hand (H)"}
            >
              <Hand className="w-4 h-4 sm:w-5 sm:h-5" />
            </DockButton>

            <DockButton
              onClick={isRecording ? stopRecording : startRecording}
              active={isRecording}
              activeClass="bg-red-600 text-white animate-pulse"
              inactiveClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              title={isRecording ? "Stop recording" : "Record meeting"}
            >
              {isRecording ? (
                <Square className="w-4 h-4 fill-current" />
              ) : (
                <Circle className="w-4 h-4 text-red-400 fill-red-400" />
              )}
            </DockButton>

            <div className="w-px h-6 bg-white/10 mx-0.5 hidden sm:block" />

            <DockButton
              onClick={() => setSideTab((cur) => (cur === "people" ? null : "people"))}
              active={sideTab === "people"}
              activeClass="bg-teal-500/25 text-teal-300 ring-1 ring-teal-400/40"
              inactiveClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              title="Participants"
              badge={raisedHandCount > 0 ? raisedHandCount : undefined}
              badgeColor="bg-amber-400 text-slate-950"
            >
              <Users className="w-4 h-4 sm:w-5 sm:h-5" />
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
              <MessageSquare className="w-4 h-4 sm:w-5 sm:h-5" />
            </DockButton>

            <DockButton
              onClick={() => setSideTab((cur) => (cur === "notes" ? null : "notes"))}
              active={sideTab === "notes"}
              activeClass="bg-teal-500/25 text-teal-300 ring-1 ring-teal-400/40"
              inactiveClass="bg-white/[0.09] hover:bg-white/[0.15] text-slate-100"
              title="Meeting notes"
            >
              <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
            </DockButton>

            <Button
              onClick={leaveMeeting}
              className="rounded-full h-10 sm:h-11 px-4 sm:px-5 bg-red-600 hover:bg-red-500 text-white font-semibold text-xs sm:text-sm ml-1 cursor-pointer shrink-0"
            >
              <PhoneOff className="w-4 h-4 sm:mr-1.5" />
              <span className="hidden sm:inline">Leave</span>
            </Button>
          </div>
        </footer>
      </div>

      {/* Side Drawer (Chat / People / Notes) */}
      {sideTab && (
        <aside className="fixed inset-0 sm:static sm:w-[340px] lg:w-[360px] bg-[#0E141C] border-l border-white/[0.08] flex flex-col z-40 shrink-0">
          {/* Tabs Header */}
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

            <button
              type="button"
              onClick={() => setSideTab(null)}
              className="w-8 h-8 rounded-lg hover:bg-white/[0.07] flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              aria-label="Close panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* CHAT TAB */}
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

                          {/* Hover Quick Emoji Reaction Picker on message */}
                          <div
                            className={`opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute -top-7 ${
                              isSelf ? "right-0" : "left-0"
                            } flex items-center gap-0.5 bg-[#161E29] border border-white/12 rounded-full px-1.5 py-0.5 shadow-xl z-10`}
                          >
                            {MESSAGE_REACTIONS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => toggleMessageReaction(msg.id, emoji)}
                                className="w-6 h-6 rounded-full hover:bg-white/10 hover:scale-125 transition-all flex items-center justify-center text-xs cursor-pointer"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Stacked Reactions */}
                        {reactionEntries.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {reactionEntries.map(([emoji, users]) => {
                              const reacted = users.includes(myIdRef.current);
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => toggleMessageReaction(msg.id, emoji)}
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

              {/* Quick Emoji Strip + Input */}
              <div className="p-3 border-t border-white/[0.07] bg-[#0B1016] space-y-2 relative">
                {showEmojiPicker && (
                  <div className="absolute bottom-[104px] right-3 z-50">
                    <EmojiPickerPanel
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

          {/* PEOPLE TAB */}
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
                  {/* Self */}
                  <div
                    className={`flex items-center gap-3 p-2.5 rounded-xl border ${
                      isHandRaised
                        ? "bg-amber-500/10 border-amber-400/30"
                        : "bg-white/[0.04] border-white/[0.05]"
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${avatarColorFor(
                        displayName
                      )}`}
                    >
                      {displayName[0]?.toUpperCase()}
                    </div>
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

                  {/* Others */}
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

          {/* NOTES TAB */}
          {sideTab === "notes" && (
            <div className="flex-1 flex flex-col p-4 gap-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{notesSaved ? "Saved automatically" : "Shared scratchpad (local)"}</span>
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
  isMuted,
  isHandRaised,
  compact = false,
}: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  hasStream: boolean;
  name: string;
  isMuted: boolean;
  isHandRaised: boolean;
  compact?: boolean;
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
        className={`w-full h-full object-cover scale-x-[-1] ${hasStream ? "block" : "hidden"}`}
      />
      {!hasStream && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-slate-800/70 via-slate-900 to-slate-950 gap-2">
          <div
            className={`${
              compact ? "w-11 h-11 text-lg" : "w-20 h-20 text-3xl"
            } rounded-full flex items-center justify-center font-display font-bold shadow-xl ${avatarColorFor(
              name
            )}`}
          >
            {(name || "Y")[0]?.toUpperCase()}
          </div>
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
  return (
    <div
      className={`relative bg-slate-900 rounded-2xl overflow-hidden border ${
        participant.avatarUrl ? "border-teal-400/35 speaking-ring" : "border-white/10"
      } shadow-2xl aspect-video flex items-center justify-center ${
        compact ? "w-40 lg:w-full shrink-0" : "w-full"
      }`}
    >
      {participant.avatarUrl ? (
        <img
          src={participant.avatarUrl}
          alt={participant.name}
          className="w-full h-full object-cover object-top"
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
        ) : participant.avatarUrl ? (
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
