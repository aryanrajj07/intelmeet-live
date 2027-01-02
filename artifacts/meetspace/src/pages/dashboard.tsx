import { useState, useMemo, useEffect } from "react";
import { useLocation } from "wouter";
import {
  useListMeetings,
  getListMeetingsQueryKey,
  useGetMe,
  getGetMeQueryKey,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GoogleSignInButton } from "@/components/google-button";
import {
  Video,
  Calendar,
  Clock,
  Plus,
  Users,
  Search,
  Link2,
  Check,
  Radio,
  ArrowUpRight,
  Trash2,
} from "lucide-react";
import { format } from "date-fns";
import { useAuth } from "@/hooks/use-auth";
import {
  avatarColorFor,
  createLocalMeeting,
  deleteLocalMeeting,
  ensureSeedMeetings,
  getAppUrl,
  getLocalMeetings,
  normalizeRoomCode,
  type LocalMeeting,
} from "@/lib/demo-store";
import {
  createCloudMeeting,
  deleteCloudMeeting,
  subscribeUserMeetings,
  type CloudMeeting,
} from "@/lib/firestore-meetings";
import { useToast } from "@/hooks/use-toast";

type FilterTab = "all" | "active" | "scheduled" | "ended";

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const {
    user: authUser,
    isFirebaseAuth,
    isDemo,
    hasBackend,
    enterDemo,
    signInWithGoogle,
    signingInGoogle,
  } = useAuth();
  const { toast } = useToast();
  const useApi = !isFirebaseAuth && hasBackend && !isDemo;

  const { data: apiUser } = useGetMe({
    query: { queryKey: getGetMeQueryKey(), enabled: useApi },
  });
  const { data: apiMeetings, isLoading: apiLoading } = useListMeetings({
    query: { queryKey: getListMeetingsQueryKey(), enabled: useApi },
  });

  const [cloudMeetings, setCloudMeetings] = useState<CloudMeeting[]>([]);
  const [cloudLoading, setCloudLoading] = useState(isFirebaseAuth);
  const [localMeetings, setLocalMeetings] = useState<LocalMeeting[]>(() => {
    if (authUser && !isFirebaseAuth) return ensureSeedMeetings(authUser);
    return getLocalMeetings();
  });
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [joinCode, setJoinCode] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Realtime Cloud Firestore meetings subscription when signed in with Google
  useEffect(() => {
    if (!isFirebaseAuth || !authUser) {
      setCloudLoading(false);
      return;
    }
    setCloudLoading(true);
    const unsub = subscribeUserMeetings(
      authUser.id,
      (rows) => {
        setCloudMeetings(rows);
        setCloudLoading(false);
      },
      () => {
        setCloudLoading(false);
      }
    );
    return () => unsub();
  }, [isFirebaseAuth, authUser]);

  const user = useApi ? apiUser : authUser;

  const meetings: LocalMeeting[] = useMemo(() => {
    if (isFirebaseAuth) {
      return cloudMeetings
        .filter((m) => m.status !== "deleted")
        .map((m) => ({
          id: m.id,
          title: m.title,
          hostId: m.hostId,
          hostName: m.hostName,
          roomCode: m.roomCode,
          status: m.status as "active" | "scheduled" | "ended",
          scheduledAt: m.scheduledAt,
          startedAt: m.status === "active" ? m.createdAt : null,
          endedAt: null,
          duration: null,
          notes: m.notes,
          participants: m.memberIds.map((uid) => ({
            userId: uid,
            name: uid === m.hostId ? m.hostName : "Member",
            joinedAt: m.createdAt,
          })),
          createdAt: m.createdAt,
          updatedAt: m.updatedAt,
        }));
    }
    if (useApi) {
      return (apiMeetings || []).map((m) => ({
        ...m,
        hostName: m.hostName || "Host",
        status: (m.status as "scheduled" | "active" | "ended") || "scheduled",
        participants: m.participants || [],
      }));
    }
    return localMeetings;
  }, [isFirebaseAuth, cloudMeetings, useApi, apiMeetings, localMeetings]);

  const stats = useMemo(() => {
    const totalMeetings = meetings.length;
    const totalDuration = meetings.reduce((sum, m) => sum + (m.duration || 0), 0);
    const activeCount = meetings.filter((m) => m.status === "active").length;
    const upcomingCount = meetings.filter((m) => m.status === "scheduled").length;
    const hostedCount = meetings.filter((m) => m.hostId === user?.id).length;
    return { totalMeetings, totalDuration, activeCount, upcomingCount, hostedCount };
  }, [meetings, user?.id]);

  const filteredMeetings = useMemo(() => {
    return meetings.filter((m) => {
      const statusOk = filter === "all" || m.status === filter;
      const q = search.trim().toLowerCase();
      const searchOk =
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.roomCode.toLowerCase().includes(q) ||
        m.hostName.toLowerCase().includes(q);
      return statusOk && searchOk;
    });
  }, [meetings, filter, search]);

  const handleInstantMeeting = async () => {
    if (isFirebaseAuth && authUser) {
      setCreating(true);
      try {
        const created = await createCloudMeeting(
          { uid: authUser.id, displayName: authUser.name, photoURL: authUser.avatarUrl || "" },
          "Instant Video Meeting"
        );
        setLocation(`/room/${created.roomCode}`);
      } finally {
        setCreating(false);
      }
      return;
    }
    const activeUser = user || enterDemo("Guest Host");
    const created = createLocalMeeting({
      title: "Instant Video Meeting",
      host: activeUser,
    });
    setLocalMeetings(getLocalMeetings());
    setLocation(`/room/${created.roomCode}`);
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(joinCode);
    if (!cleaned) return;
    setLocation(`/room/${cleaned}`);
  };

  const copyInvite = (meeting: LocalMeeting) => {
    const url = getAppUrl(`/room/${meeting.roomCode}`);
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(meeting.id);
    toast({ title: "Invite link copied — share it with anyone!", description: url });
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleDelete = async (meeting: LocalMeeting) => {
    if (isFirebaseAuth) {
      if (meeting.hostId !== authUser?.id) return;
      await deleteCloudMeeting(meeting.roomCode);
      toast({ title: "Meeting deleted", description: `"${meeting.title}" was removed.` });
      return;
    }
    if (useApi) return;
    deleteLocalMeeting(meeting.id);
    setLocalMeetings(getLocalMeetings());
    toast({ title: "Meeting removed", description: `"${meeting.title}" was deleted.` });
  };

  const filterTabs: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: "all", label: "All", count: meetings.length },
    { id: "active", label: "Live", count: stats.activeCount },
    { id: "scheduled", label: "Scheduled", count: stats.upcomingCount },
    { id: "ended", label: "Past", count: meetings.filter((m) => m.status === "ended").length },
  ];

  const firstName = (user?.name || "Host").split(" ")[0];
  const isLoading = isFirebaseAuth ? cloudLoading : useApi ? apiLoading : false;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-50">
            Welcome back, {firstName}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {isFirebaseAuth
              ? "Your meetings sync live across all devices with your Google account."
              : "Start a meeting now, or sign in with Google to sync rooms across devices."}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            onClick={() => setLocation("/meetings/new")}
            className="h-10 rounded-xl border-white/12 bg-white/[0.03] hover:bg-white/[0.07] text-slate-100 cursor-pointer"
          >
            <Calendar className="w-4 h-4 mr-1.5 text-slate-300" />
            Schedule
          </Button>
          <Button
            disabled={creating}
            onClick={() => void handleInstantMeeting()}
            className="h-10 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold px-4 shadow-lg shadow-teal-950/40 cursor-pointer"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            {creating ? "Starting..." : "New Meeting"}
          </Button>
        </div>
      </div>

      {/* Prompt upgrade banner when in local guest mode */}
      {!isFirebaseAuth && isDemo && (
        <div className="rounded-2xl border border-teal-500/25 bg-teal-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-teal-100">
              Sign in with Google for real cross-device meetings
            </p>
            <p className="text-xs text-teal-200/80">
              Invite friends on any phone or laptop to join the same video call, chat, and share live emojis.
            </p>
          </div>
          <GoogleSignInButton
            onClick={() => void signInWithGoogle()}
            loading={signingInGoogle}
            size="sm"
            className="h-9 px-4 shrink-0"
          />
        </div>
      )}

      {/* Quick Join Strip */}
      <div className="surface-panel rounded-2xl border border-white/[0.08] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-teal-500/15 text-teal-400 flex items-center justify-center shrink-0">
            <Video className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-slate-100">
              Join a room by code
            </h2>
            <p className="text-xs text-slate-400">
              Paste any meeting code to jump straight into video, live chat, and emoji reactions.
            </p>
          </div>
        </div>
        <form onSubmit={handleJoinByCode} className="flex items-center gap-2 w-full md:w-auto">
          <Input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="Paste link or room code"
            className="h-10 md:w-56 bg-black/30 border-white/10 font-mono text-sm rounded-xl focus-visible:ring-teal-500/60"
          />
          <Button
            type="submit"
            disabled={!joinCode.trim()}
            className="h-10 px-5 rounded-xl bg-slate-800 hover:bg-teal-500 hover:text-slate-950 text-slate-100 font-medium transition-colors cursor-pointer disabled:opacity-40"
          >
            Join Room
          </Button>
        </form>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Meetings" value={stats.totalMeetings} icon={Video} tone="teal" />
        <StatCard label="Live Now" value={stats.activeCount} icon={Radio} tone="emerald" />
        <StatCard label="Upcoming" value={stats.upcomingCount} icon={Calendar} tone="amber" />
        <StatCard label="Hosted by You" value={stats.hostedCount} icon={Clock} tone="sky" />
      </div>

      {/* Meetings List Header + Filters */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
                  filter === tab.id
                    ? "bg-teal-500 text-slate-950 font-semibold"
                    : "bg-white/[0.04] text-slate-400 hover:text-slate-100 hover:bg-white/[0.08]"
                }`}
              >
                {tab.label}
                <span className={`ml-1.5 ${filter === tab.id ? "text-slate-900/75" : "text-slate-500"}`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search title or code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 bg-white/[0.04] border-white/10 rounded-xl text-sm focus-visible:ring-teal-500/60"
            />
          </div>
        </div>

        {/* Cards */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-32 rounded-2xl bg-white/[0.03] border border-white/[0.06] animate-pulse"
              />
            ))}
          </div>
        ) : filteredMeetings.length === 0 ? (
          <div className="surface-panel rounded-2xl border border-dashed border-white/15 p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-teal-500/12 mx-auto flex items-center justify-center text-teal-400">
              <Video className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-semibold text-slate-200">
              {meetings.length === 0 ? "Create your first live meeting" : "No meetings match your filter"}
            </h3>
            <p className="text-sm text-slate-400 max-w-sm mx-auto">
              Start an instant room in one click and share the link with anyone to join.
            </p>
            <Button
              onClick={() => void handleInstantMeeting()}
              className="mt-2 bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold rounded-xl cursor-pointer"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Start Instant Meeting
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredMeetings.map((meeting) => {
              const isLive = meeting.status === "active";
              const isEnded = meeting.status === "ended";
              const canDelete = isFirebaseAuth ? meeting.hostId === authUser?.id : !useApi;
              return (
                <div
                  key={meeting.id}
                  className="surface-panel rounded-2xl border border-white/[0.08] p-5 flex flex-col justify-between gap-4 hover:border-white/20 transition-all group"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2">
                        {isLive ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                            Live
                          </span>
                        ) : isEnded ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.06] text-slate-400 text-[11px] font-medium">
                            Ended
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[11px] font-medium">
                            Scheduled
                          </span>
                        )}
                        <span className="font-mono text-[11px] text-slate-500">
                          {meeting.roomCode}
                        </span>
                      </div>

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(meeting)}
                          title="Delete meeting"
                          className="text-slate-600 hover:text-red-400 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setLocation(`/meetings/${meeting.id}`)}
                      className="text-left block group/title cursor-pointer"
                    >
                      <h3 className="text-base font-semibold text-slate-100 group-hover/title:text-teal-300 transition-colors flex items-center gap-1">
                        {meeting.title}
                        <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover/title:opacity-100 transition-opacity" />
                      </h3>
                    </button>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-500" />
                        {meeting.scheduledAt
                          ? format(new Date(meeting.scheduledAt), "MMM d, h:mm a")
                          : format(new Date(meeting.createdAt), "MMM d, yyyy")}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-slate-500" />
                        {meeting.participants.length || 1} member
                        {meeting.participants.length === 1 ? "" : "s"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-white/[0.06] gap-2">
                    <div className="flex -space-x-2">
                      {meeting.participants.slice(0, 4).map((p, idx) => (
                        <div
                          key={`${p.userId}-${idx}`}
                          title={p.name}
                          className={`w-7 h-7 rounded-full ring-2 ring-[#111720] flex items-center justify-center text-[10px] font-bold ${avatarColorFor(
                            p.name
                          )}`}
                        >
                          {p.name[0]?.toUpperCase()}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => copyInvite(meeting)}
                        className="h-8 px-2.5 rounded-lg text-xs text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] cursor-pointer"
                      >
                        {copiedId === meeting.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 mr-1 text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Link2 className="w-3.5 h-3.5 mr-1" />
                            Invite
                          </>
                        )}
                      </Button>

                      {isEnded ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setLocation(`/meetings/${meeting.id}`)}
                          className="h-8 px-3 rounded-lg text-xs border-white/12 bg-white/[0.03] hover:bg-white/[0.08] cursor-pointer"
                        >
                          View Recap
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() => setLocation(`/room/${meeting.roomCode}`)}
                          className={`h-8 px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            isLive
                              ? "bg-teal-500 hover:bg-teal-400 text-slate-950"
                              : "bg-slate-800 hover:bg-teal-500 hover:text-slate-950 text-slate-100"
                          }`}
                        >
                          <Video className="w-3.5 h-3.5 mr-1" />
                          Join
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  tone: "teal" | "emerald" | "amber" | "sky";
}) {
  const tones = {
    teal: "bg-teal-500/12 text-teal-400",
    emerald: "bg-emerald-500/12 text-emerald-400",
    amber: "bg-amber-500/12 text-amber-400",
    sky: "bg-sky-500/12 text-sky-400",
  };
  return (
    <div className="surface-panel rounded-2xl border border-white/[0.08] p-5 flex items-start justify-between gap-3">
      <div>
        <p className="text-xs font-medium text-slate-400">{label}</p>
        <p className="text-2xl sm:text-3xl font-bold text-slate-50 mt-1.5 font-display">
          {value}
        </p>
      </div>
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${tones[tone]}`}>
        <Icon className="w-4 h-4" />
      </div>
    </div>
  );
}
