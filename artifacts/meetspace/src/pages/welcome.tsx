import { useState, useRef } from "react";
import { Link, useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  Video,
  MessageSquare,
  Smile,
  ArrowRight,
  Mic,
  MicOff,
  MonitorUp,
  Hand,
  Radio,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BrandLogo } from "@/components/brand-logo";
import { GoogleSignInButton, OpenInBrowserLink } from "@/components/google-button";
import { useAuth } from "@/hooks/use-auth";
import { QUICK_REACTIONS } from "@/lib/emoji-data";
import { createLocalMeeting, normalizeRoomCode } from "@/lib/demo-store";
import { createCloudMeeting } from "@/lib/firestore-meetings";

interface FloatingBurst {
  id: number;
  emoji: string;
  left: number;
  drift: number;
}

const PREVIEW_MESSAGES = [
  { id: 1, sender: "Maya", text: "Audio sounds super crisp today ✨", time: "10:02", color: "text-teal-300" },
  { id: 2, sender: "Rohan", text: "Sharing the updated Figma flow now 🚀", time: "10:03", color: "text-amber-300" },
  { id: 3, sender: "Ananya", text: "Love the new reaction animations! 🎉🔥", time: "10:03", color: "text-sky-300" },
];

export default function Welcome() {
  const [, setLocation] = useLocation();
  const {
    enterDemo,
    isAuthenticated,
    isFirebaseAuth,
    user,
    signInWithGoogle,
    signingInGoogle,
    authError,
    needsExternalBrowser,
    externalUrl,
  } = useAuth();
  const [joinCode, setJoinCode] = useState("");
  const [creatingMeeting, setCreatingMeeting] = useState(false);
  const [previewMuted, setPreviewMuted] = useState(false);
  const [previewHand, setPreviewHand] = useState(false);
  const [bursts, setBursts] = useState<FloatingBurst[]>([]);
  const [previewMsgs, setPreviewMsgs] = useState(PREVIEW_MESSAGES);
  const burstId = useRef(0);

  const fireEmoji = (emoji: string) => {
    const id = ++burstId.current;
    const left = 18 + Math.random() * 64;
    const drift = (Math.random() - 0.5) * 34;
    setBursts((prev) => [...prev, { id, emoji, left, drift }]);
    setTimeout(() => {
      setBursts((prev) => prev.filter((b) => b.id !== id));
    }, 3100);
  };

  const handleGoogleLogin = async () => {
    const signedIn = await signInWithGoogle();
    if (signedIn) setLocation("/dashboard");
  };

  const handleInstantMeeting = async () => {
    if (isFirebaseAuth && user) {
      setCreatingMeeting(true);
      try {
        const meeting = await createCloudMeeting(
          { uid: user.id, displayName: user.name, photoURL: user.avatarUrl || "" },
          "Instant Video Meeting"
        );
        setLocation(`/room/${meeting.roomCode}`);
      } finally {
        setCreatingMeeting(false);
      }
      return;
    }
    // Deferred Google sign-in: try Google popup for real cross-device rooms, fall back smoothly to lobby if closed/blocked
    const signedIn = await signInWithGoogle();
    if (signedIn) {
      setCreatingMeeting(true);
      try {
        const meeting = await createCloudMeeting(
          { uid: signedIn.id, displayName: signedIn.name, photoURL: signedIn.avatarUrl || "" },
          "Instant Video Meeting"
        );
        setLocation(`/room/${meeting.roomCode}`);
      } finally {
        setCreatingMeeting(false);
      }
      return;
    }
    // Stay on page showing Open in Browser link if popup blocked/unauthorized, user can also click guest room
  };

  const handleGuestQuickRoom = () => {
    const activeUser = user || enterDemo("Guest Host");
    const meeting = createLocalMeeting({ title: "Instant Video Meeting", host: activeUser });
    setLocation(`/room/${meeting.roomCode}`);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(joinCode);
    if (!cleaned) return;
    setLocation(`/room/${cleaned}`);
  };

  const handleOpenDashboard = () => {
    if (!isAuthenticated) {
      enterDemo("Guest Host");
    }
    setLocation("/dashboard");
  };

  const sendPreviewQuickChat = (emoji: string) => {
    fireEmoji(emoji);
    setPreviewMsgs((prev) => [
      ...prev.slice(-2),
      {
        id: Date.now(),
        sender: "You",
        text: emoji,
        time: "Now",
        color: "text-teal-400",
      },
    ]);
  };

  const mayaImg = `${import.meta.env.BASE_URL}images/maya.jpg`;

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground overflow-x-hidden">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-background/75 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="hover:opacity-90 transition-opacity">
            <BrandLogo size="md" />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm text-slate-300">
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#live-preview" className="hover:text-white transition-colors">
              Live Preview
            </a>
            <button
              type="button"
              onClick={handleOpenDashboard}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Workspace
            </button>
          </nav>

          <div className="flex items-center gap-2.5">
            {isFirebaseAuth ? (
              <Button
                onClick={() => setLocation("/dashboard")}
                className="bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold rounded-full px-5 h-9 text-sm shadow-lg shadow-teal-500/15 cursor-pointer"
              >
                Open Dashboard
              </Button>
            ) : (
              <>
                <GoogleSignInButton
                  onClick={handleGoogleLogin}
                  loading={signingInGoogle}
                  size="sm"
                  label="Sign in with Google"
                  className="rounded-full px-4 h-9 text-xs sm:text-sm"
                />
                <Button
                  onClick={handleGuestQuickRoom}
                  className="hidden sm:inline-flex bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold rounded-full px-4 h-9 text-sm shadow-lg shadow-teal-500/15 cursor-pointer"
                >
                  <Video className="w-3.5 h-3.5 mr-1.5" />
                  Try Demo
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="max-w-7xl mx-auto px-5 sm:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            {/* Left Copy & Instant Actions */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
              className="lg:col-span-5 space-y-7"
            >
              <div className="space-y-4">
                <h1 className="text-4xl sm:text-5xl lg:text-[3.45rem] font-extrabold text-slate-50 leading-[1.06] tracking-[-0.03em]">
                  Video meetings that feel{" "}
                  <span className="text-teal-400">genuinely alive.</span>
                </h1>
                <p className="text-base sm:text-lg text-slate-400 leading-relaxed max-w-lg">
                  Sign in with Google in one click to create or join live HD meetings, chat with text and emojis, float reactions across the stage, and share your screen.
                </p>
              </div>

              {/* Primary CTA + Join Form */}
              <div className="space-y-3.5">
                <div className="flex flex-col sm:flex-row gap-3">
                  <Button
                    id="hero-start-meeting"
                    size="lg"
                    disabled={creatingMeeting || signingInGoogle}
                    onClick={() => void handleInstantMeeting()}
                    className="bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold h-12 px-6 rounded-xl shadow-xl shadow-teal-950/50 transition-all hover:-translate-y-0.5 cursor-pointer"
                  >
                    <Video className="w-4 h-4 mr-2" />
                    {creatingMeeting ? "Creating room..." : "New Instant Meeting"}
                  </Button>
                  {!isFirebaseAuth ? (
                    <GoogleSignInButton
                      onClick={handleGoogleLogin}
                      loading={signingInGoogle}
                      variant="outline"
                      size="lg"
                      label="Continue with Google"
                      className="h-12 px-5"
                    />
                  ) : (
                    <Button
                      id="hero-open-dashboard"
                      size="lg"
                      variant="outline"
                      onClick={handleOpenDashboard}
                      className="h-12 px-5 rounded-xl border-white/12 bg-white/[0.03] hover:bg-white/[0.07] text-slate-100 cursor-pointer"
                    >
                      Open Workspace
                      <ArrowRight className="w-4 h-4 ml-1.5" />
                    </Button>
                  )}
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-3 text-xs text-amber-200 space-y-2 max-w-md"
                  >
                    <p>{authError}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {needsExternalBrowser && <OpenInBrowserLink url={externalUrl} />}
                      <button
                        type="button"
                        onClick={handleGuestQuickRoom}
                        className="text-teal-300 hover:text-teal-200 font-semibold underline underline-offset-2 cursor-pointer"
                      >
                        Or start guest preview room →
                      </button>
                    </div>
                  </div>
                )}

                <form
                  onSubmit={handleJoinSubmit}
                  className="flex items-center gap-2 max-w-md pt-1"
                >
                  <Input
                    id="hero-room-code"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                    placeholder="Enter room code (e.g. DES-2048-SYN)"
                    className="h-11 bg-white/[0.04] border-white/10 text-slate-100 placeholder:text-slate-500 rounded-xl font-mono text-xs sm:text-sm focus-visible:ring-teal-500/60"
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={!joinCode.trim()}
                    className="h-11 px-5 rounded-xl font-medium bg-slate-800 hover:bg-teal-500 hover:text-slate-950 text-slate-100 disabled:opacity-40 cursor-pointer transition-colors"
                  >
                    Join
                  </Button>
                </form>

                {!isFirebaseAuth && !authError && (
                  <button
                    type="button"
                    id="hero-open-dashboard"
                    onClick={handleOpenDashboard}
                    className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-teal-300 transition-colors cursor-pointer"
                  >
                    Or explore workspace in local guest mode
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Subtle trust strip */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
                  No download needed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Smile className="w-3.5 h-3.5 text-amber-400" />
                  Live emoji reactions
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-teal-400" />
                  Multi-tab &amp; WebRTC ready
                </span>
              </div>
            </motion.div>

            {/* Right Interactive Live Room Preview */}
            <motion.div
              id="live-preview"
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.55, delay: 0.08, ease: "easeOut" }}
              className="lg:col-span-7 relative"
            >
              <div className="surface-panel rounded-2xl border border-white/10 overflow-hidden shadow-2xl">
                {/* Mockup Window Topbar */}
                <div className="h-11 px-4 border-b border-white/[0.07] bg-slate-950/60 flex items-center justify-between">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-[11px] font-medium">
                      <Radio className="w-3 h-3 animate-pulse" />
                      LIVE
                    </span>
                    <span className="text-xs font-medium text-slate-200 truncate">
                      Product Design Critique
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
                    <span className="hidden sm:inline bg-white/[0.05] px-2 py-0.5 rounded">
                      DES-2048-SYN
                    </span>
                    <span className="text-teal-300">14:28</span>
                  </div>
                </div>

                {/* Video Stage + Live Chat Preview */}
                <div className="grid grid-cols-1 md:grid-cols-12 relative">
                  {/* Floating emoji overlay */}
                  <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
                    <AnimatePresence>
                      {bursts.map((b) => (
                        <span
                          key={b.id}
                          style={{
                            left: `${b.left}%`,
                            bottom: "64px",
                            ["--drift-x" as string]: `${b.drift}px`,
                          }}
                          className="absolute text-3xl sm:text-4xl animate-emoji-float drop-shadow-xl"
                        >
                          {b.emoji}
                        </span>
                      ))}
                    </AnimatePresence>
                  </div>

                  {/* Tiles */}
                  <div className="md:col-span-8 p-3.5 grid grid-cols-2 gap-3 bg-[#090D12]">
                    {/* Main speaker tile with generated studio portrait */}
                    <div className="relative col-span-2 aspect-[16/9] rounded-xl overflow-hidden border border-teal-400/35 bg-slate-900 speaking-ring">
                      <img
                        src={mayaImg}
                        alt="Maya Nair speaking in an IntelMeet video call"
                        className="w-full h-full object-cover object-top"
                      />
                      <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 to-transparent" />
                      <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-lg text-xs text-white font-medium">
                        <span className="flex items-end gap-[2px] h-3 w-3">
                          <span className="w-[3px] bg-teal-400 rounded-full eq-bar-1" />
                          <span className="w-[3px] bg-teal-400 rounded-full eq-bar-2" />
                          <span className="w-[3px] bg-teal-400 rounded-full eq-bar-3" />
                        </span>
                        Maya Nair
                      </div>
                      {previewHand && (
                        <div className="absolute top-2.5 right-2.5 bg-amber-400 text-slate-950 rounded-full px-2.5 py-1 text-xs font-semibold shadow-lg flex items-center gap-1">
                          <span>✋</span> Hand raised
                        </div>
                      )}
                    </div>

                    {/* Secondary tile 1 */}
                    <div className="relative aspect-[16/10] rounded-xl overflow-hidden border border-white/[0.08] bg-gradient-to-br from-slate-800/90 to-slate-900 flex items-center justify-center">
                      <div className="w-11 h-11 rounded-full bg-amber-600/80 text-amber-50 font-display font-bold flex items-center justify-center text-base shadow-lg">
                        RV
                      </div>
                      <div className="absolute bottom-2 left-2 bg-black/55 backdrop-blur-md px-2 py-0.5 rounded text-[11px] text-slate-100">
                        Rohan
                      </div>
                    </div>

                    {/* Secondary tile 2 */}
                    <div className="relative aspect-[16/10] rounded-xl overflow-hidden border border-white/[0.08] bg-gradient-to-br from-teal-950/70 to-slate-900 flex items-center justify-center">
                      <div className="w-11 h-11 rounded-full bg-teal-600/85 text-teal-50 font-display font-bold flex items-center justify-center text-base shadow-lg">
                        AI
                      </div>
                      <div className="absolute bottom-2 left-2 bg-black/55 backdrop-blur-md px-2 py-0.5 rounded text-[11px] text-slate-100">
                        Ananya
                      </div>
                    </div>
                  </div>

                  {/* Mini Live Chat Column */}
                  <div className="md:col-span-4 border-t md:border-t-0 md:border-l border-white/[0.07] bg-slate-950/55 flex flex-col">
                    <div className="px-3.5 py-2.5 border-b border-white/[0.06] flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                      <MessageSquare className="w-3.5 h-3.5 text-teal-400" />
                      Live Chat
                    </div>
                    <div className="flex-1 p-3 space-y-2.5 min-h-[140px]">
                      {previewMsgs.map((m) => (
                        <div key={m.id} className="space-y-0.5">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className={`font-semibold ${m.color}`}>{m.sender}</span>
                            <span className="text-slate-500">{m.time}</span>
                          </div>
                          <div className="bg-white/[0.05] border border-white/[0.05] rounded-lg px-2.5 py-1.5 text-xs text-slate-200 leading-snug">
                            {m.text}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="p-2.5 border-t border-white/[0.06] bg-black/20">
                      <p className="text-[10px] text-slate-400 mb-1.5 px-0.5">
                        Try sending a live reaction:
                      </p>
                      <div className="flex items-center justify-between gap-1">
                        {QUICK_REACTIONS.slice(0, 6).map((r) => (
                          <button
                            key={r.emoji}
                            type="button"
                            onClick={() => sendPreviewQuickChat(r.emoji)}
                            title={r.label}
                            className="w-8 h-8 rounded-lg bg-white/[0.04] hover:bg-teal-500/20 hover:scale-110 active:scale-95 transition-all flex items-center justify-center text-base cursor-pointer"
                          >
                            {r.emoji}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom Interactive Controls Strip */}
                <div className="px-4 py-3 border-t border-white/[0.07] bg-slate-950/85 flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-400 hidden sm:inline">
                    Interactive preview — tap emojis or controls
                  </span>
                  <div className="flex items-center gap-2 mx-auto sm:mx-0">
                    <button
                      type="button"
                      onClick={() => setPreviewMuted((v) => !v)}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        previewMuted
                          ? "bg-red-500/20 text-red-400"
                          : "bg-white/[0.08] text-slate-100 hover:bg-white/[0.14]"
                      }`}
                      title={previewMuted ? "Unmute" : "Mute"}
                    >
                      {previewMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => fireEmoji("👏")}
                      className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                      title="Share screen"
                    >
                      <MonitorUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewHand((v) => !v)}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        previewHand
                          ? "bg-amber-400/25 text-amber-300"
                          : "bg-white/[0.08] text-slate-100 hover:bg-white/[0.14]"
                      }`}
                      title="Raise hand"
                    >
                      <Hand className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleInstantMeeting}
                      className="h-9 px-4 rounded-full bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      Try Live Room
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Focused 3-column Feature Strip */}
        <section id="features" className="border-t border-white/[0.06] bg-slate-950/35">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-16 lg:py-20">
            <div className="max-w-2xl mb-12">
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-50 mb-3">
                Everything your meeting needs, right in the room
              </h2>
              <p className="text-slate-400 text-sm sm:text-base">
                Designed to feel calm, fast, and expressive from the moment you join.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="surface-panel rounded-2xl border border-white/[0.08] p-6 space-y-3 hover:border-teal-500/30 transition-colors">
                <div className="w-10 h-10 rounded-xl bg-teal-500/15 text-teal-400 flex items-center justify-center">
                  <Video className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-semibold text-slate-100">
                  HD Video &amp; Pre-Join Lobby
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Check your camera and mic before stepping in. Switch smoothly between grid view, spotlight screen share, and audio-only fallback.
                </p>
              </div>

              <div className="surface-panel rounded-2xl border border-white/[0.08] p-6 space-y-3 hover:border-amber-500/30 transition-colors">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
                  <Smile className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-semibold text-slate-100">
                  Rich Text Chat &amp; Emojis
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Send messages with a searchable categorized emoji picker, react directly to chat bubbles, and burst floating reactions over the video stage.
                </p>
              </div>

              <div className="surface-panel rounded-2xl border border-white/[0.08] p-6 space-y-3 hover:border-sky-500/30 transition-colors">
                <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-semibold text-slate-100">
                  Notes &amp; Instant Recordings
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Capture meeting notes alongside chat, record directly to WebM, replay clips in your Recordings library, and share invite links in one click.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/[0.06] py-8 px-5 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <BrandLogo size="sm" />
          <p className="text-xs text-slate-500">
            IntelMeet — Video meetings, live chat, and expressive emoji reactions.
          </p>
          <div className="flex items-center gap-4 text-xs text-slate-400">
            <button
              type="button"
              onClick={handleInstantMeeting}
              className="hover:text-teal-400 transition-colors cursor-pointer"
            >
              Instant Room
            </button>
            <Link href="/login" className="hover:text-white transition-colors">
              Sign In
            </Link>
            <Link href="/register" className="hover:text-white transition-colors">
              Create Account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
