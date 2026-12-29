import { useEffect, useState } from "react";
import { useRoute, useLocation } from "wouter";
import { useGetMeeting } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import {
  Video,
  Calendar,
  Clock,
  Users,
  FileText,
  Link2,
  Check,
  Download,
  ArrowLeft,
  Sparkles,
} from "lucide-react";
import { format } from "date-fns";
import { useAuth } from "@/hooks/use-auth";
import { avatarColorFor, findLocalMeeting, getAppUrl, getRoomNotes, type LocalMeeting } from "@/lib/demo-store";
import { getCloudMeeting } from "@/lib/firestore-meetings";
import { useToast } from "@/hooks/use-toast";

export default function MeetingDetail() {
  const [, params] = useRoute("/meetings/:id");
  const id = params?.id || "";
  const [, setLocation] = useLocation();
  const { isFirebaseAuth, isDemo, hasBackend } = useAuth();
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const [cloudMeeting, setCloudMeeting] = useState<LocalMeeting | null>(null);
  const [cloudLoading, setCloudLoading] = useState(isFirebaseAuth);

  const useApi = !isFirebaseAuth && hasBackend && !isDemo;
  const { data: apiMeeting, isLoading } = useGetMeeting(id, {
    query: { enabled: useApi && !!id, queryKey: ["getMeeting", id] },
  });

  useEffect(() => {
    if (!isFirebaseAuth || !id) {
      setCloudLoading(false);
      return;
    }
    setCloudLoading(true);
    getCloudMeeting(id)
      .then((m) => {
        if (!m || m.status === "deleted") {
          setCloudMeeting(null);
          return;
        }
        setCloudMeeting({
          id: m.id,
          title: m.title,
          hostId: m.hostId,
          hostName: m.hostName,
          roomCode: m.roomCode,
          status: m.status as "active" | "scheduled" | "ended",
          scheduledAt: m.scheduledAt,
          duration: null,
          notes: m.notes,
          participants: m.memberIds.map((uid) => ({
            userId: uid,
            name: uid === m.hostId ? m.hostName : "Member",
            joinedAt: m.createdAt,
          })),
          createdAt: m.createdAt,
          updatedAt: m.updatedAt,
        });
      })
      .catch(() => setCloudMeeting(null))
      .finally(() => setCloudLoading(false));
  }, [isFirebaseAuth, id]);

  const meeting = isFirebaseAuth ? cloudMeeting : useApi ? apiMeeting : findLocalMeeting(id);
  const localNotes = meeting
    ? ("notes" in meeting ? meeting.notes || "" : "") || getRoomNotes(meeting.roomCode)
    : "";

  if ((useApi && isLoading) || (isFirebaseAuth && cloudLoading)) {
    return (
      <div className="space-y-6 animate-pulse max-w-4xl mx-auto">
        <div className="h-9 w-1/3 bg-white/[0.06] rounded-xl" />
        <div className="h-64 bg-white/[0.04] rounded-2xl" />
      </div>
    );
  }

  if (!meeting) {
    return (
      <div className="surface-panel max-w-lg mx-auto rounded-2xl border border-white/[0.08] p-12 text-center space-y-4">
        <h2 className="text-xl font-bold text-slate-100">Meeting not found</h2>
        <p className="text-sm text-slate-400">
          This meeting may have been deleted or created on a different device.
        </p>
        <Button
          onClick={() => setLocation("/dashboard")}
          className="bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold rounded-xl cursor-pointer"
        >
          Back to Dashboard
        </Button>
      </div>
    );
  }

  const inviteUrl = getAppUrl(`/room/${meeting.roomCode}`);

  const handleCopy = () => {
    navigator.clipboard?.writeText(inviteUrl).catch(() => {});
    setCopied(true);
    toast({ title: "Invite link copied" });
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadSummary = () => {
    const content = meeting.summary || localNotes || "";
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${meeting.title.replace(/\s+/g, "-").toLowerCase()}-summary.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <button
        type="button"
        onClick={() => setLocation("/dashboard")}
        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Dashboard
      </button>

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                meeting.status === "active"
                  ? "bg-emerald-500/15 text-emerald-300"
                  : meeting.status === "ended"
                  ? "bg-white/[0.07] text-slate-400"
                  : "bg-amber-500/15 text-amber-300"
              }`}
            >
              {meeting.status === "active"
                ? "Live Now"
                : meeting.status === "scheduled"
                ? "Scheduled"
                : "Ended"}
            </span>
            <span className="font-mono text-xs text-slate-500">{meeting.roomCode}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-50">{meeting.title}</h1>
        </div>

        {meeting.status !== "ended" && (
          <Button
            onClick={() => setLocation(`/room/${meeting.roomCode}`)}
            size="lg"
            className="bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold rounded-xl px-6 cursor-pointer"
          >
            <Video className="w-4 h-4 mr-2" />
            Join Meeting
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 space-y-6">
          <div className="surface-panel p-6 rounded-2xl border border-white/[0.08] space-y-4">
            <h2 className="text-base font-semibold text-slate-100">Meeting Details</h2>
            <div className="space-y-3 text-sm text-slate-300">
              <div className="flex items-center gap-3">
                <Calendar className="w-4 h-4 text-teal-400" />
                <span>
                  {meeting.scheduledAt
                    ? format(new Date(meeting.scheduledAt), "EEEE, MMMM d, yyyy")
                    : format(new Date(meeting.createdAt), "EEEE, MMMM d, yyyy")}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <Clock className="w-4 h-4 text-teal-400" />
                <span>
                  {meeting.scheduledAt
                    ? format(new Date(meeting.scheduledAt), "h:mm a")
                    : "Instant room"}
                  {meeting.duration ? ` • ${Math.floor(meeting.duration / 60)} min` : ""}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <Users className="w-4 h-4 text-teal-400" />
                <span>Hosted by {meeting.hostName || "Host"}</span>
              </div>
            </div>

            <div className="pt-4 border-t border-white/[0.07]">
              <p className="text-xs font-medium text-slate-400 mb-2">Shareable Invite Link</p>
              <div className="flex gap-2">
                <div className="flex-1 bg-black/30 border border-white/[0.08] px-3 py-2 rounded-xl text-xs font-mono text-slate-300 truncate flex items-center">
                  {inviteUrl}
                </div>
                <Button
                  variant="outline"
                  onClick={handleCopy}
                  className="rounded-xl border-white/12 bg-white/[0.04] hover:bg-white/[0.09] cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Link2 className="w-4 h-4" />
                  )}
                </Button>
              </div>
            </div>
          </div>

          {meeting.summary && (
            <div className="surface-panel p-6 rounded-2xl border border-white/[0.08] space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  Meeting Summary
                </h2>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadSummary}
                  className="rounded-lg border-white/12 bg-white/[0.03] text-xs cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 mr-1.5" />
                  Download
                </Button>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-sm text-slate-300 leading-relaxed bg-black/20 rounded-xl p-4 border border-white/[0.05]">
                {meeting.summary}
              </pre>
            </div>
          )}

          {localNotes && (
            <div className="surface-panel p-6 rounded-2xl border border-white/[0.08] space-y-3">
              <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                <FileText className="w-4 h-4 text-teal-400" />
                Room Notes
              </h2>
              <p className="whitespace-pre-wrap text-sm text-slate-300 leading-relaxed">
                {localNotes}
              </p>
            </div>
          )}

          {meeting.recordingUrl && (
            <div className="surface-panel p-6 rounded-2xl border border-white/[0.08] space-y-4">
              <h2 className="text-base font-semibold text-slate-100">Recording</h2>
              <div className="aspect-video bg-black rounded-xl overflow-hidden border border-white/10">
                <video src={meeting.recordingUrl} controls className="w-full h-full" />
              </div>
            </div>
          )}
        </div>

        <div>
          <div className="surface-panel p-6 rounded-2xl border border-white/[0.08] space-y-4">
            <h2 className="text-base font-semibold text-slate-100">
              Members ({meeting.participants?.length || 0})
            </h2>
            <div className="space-y-3">
              {meeting.participants?.map((p, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${avatarColorFor(
                      p.name
                    )}`}
                  >
                    {p.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">{p.name}</p>
                    <p className="text-xs text-slate-500">
                      Joined {format(new Date(p.joinedAt), "h:mm a")}
                    </p>
                  </div>
                </div>
              ))}
              {(!meeting.participants || meeting.participants.length === 0) && (
                <p className="text-sm text-slate-400">No participants recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
