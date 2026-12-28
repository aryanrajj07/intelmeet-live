import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import {
  FolderClock,
  Play,
  Clock,
  Calendar,
  Download,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  deleteLocalRecording,
  formatBytes,
  formatDuration,
  getLocalRecordingBlob,
  getLocalRecordings,
  type LocalRecordingMeta,
} from "@/lib/demo-store";
import { useToast } from "@/hooks/use-toast";

export default function Recordings() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [recordings, setRecordings] = useState<LocalRecordingMeta[]>(() =>
    getLocalRecordings()
  );
  const [activeClip, setActiveClip] = useState<{
    meta: LocalRecordingMeta;
    url: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (activeClip?.url) URL.revokeObjectURL(activeClip.url);
    };
  }, [activeClip]);

  const handlePlay = async (meta: LocalRecordingMeta) => {
    const blob = await getLocalRecordingBlob(meta.id);
    if (!blob) {
      toast({
        title: "Clip unavailable",
        description: "This recording blob is no longer stored in this browser.",
        variant: "destructive",
      });
      return;
    }
    if (activeClip?.url) URL.revokeObjectURL(activeClip.url);
    setActiveClip({ meta, url: URL.createObjectURL(blob) });
  };

  const handleDownload = async (meta: LocalRecordingMeta) => {
    const blob = await getLocalRecordingBlob(meta.id);
    if (!blob) {
      toast({ title: "Clip unavailable", variant: "destructive" });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `intelmeet-${meta.roomCode.toLowerCase()}.webm`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (meta: LocalRecordingMeta) => {
    await deleteLocalRecording(meta.id);
    if (activeClip?.meta.id === meta.id) {
      URL.revokeObjectURL(activeClip.url);
      setActiveClip(null);
    }
    setRecordings(getLocalRecordings());
    toast({ title: "Recording deleted" });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-50">Recordings</h1>
          <p className="text-sm text-slate-400 mt-1">
            Replay and download video recordings captured inside your meetings.
          </p>
        </div>
        <Button
          onClick={() => setLocation("/dashboard")}
          variant="outline"
          className="rounded-xl border-white/12 bg-white/[0.03] hover:bg-white/[0.07] cursor-pointer"
        >
          <Video className="w-4 h-4 mr-1.5" />
          Go to Meetings
        </Button>
      </div>

      {/* Inline Player Modal */}
      {activeClip && (
        <div className="surface-panel rounded-2xl border border-teal-500/30 overflow-hidden">
          <div className="px-5 py-3 border-b border-white/[0.08] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                {activeClip.meta.meetingTitle}
              </h2>
              <p className="text-xs text-slate-400 font-mono">
                {activeClip.meta.roomCode} • {formatDuration(activeClip.meta.duration)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleDownload(activeClip.meta)}
                className="h-8 rounded-lg text-xs border-white/12 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 mr-1" />
                Download
              </Button>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(activeClip.url);
                  setActiveClip(null);
                }}
                className="w-8 h-8 rounded-lg hover:bg-white/[0.08] flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="aspect-video bg-black">
            <video src={activeClip.url} controls autoPlay className="w-full h-full" />
          </div>
        </div>
      )}

      {recordings.length === 0 ? (
        <div className="surface-panel rounded-2xl border border-dashed border-white/15 p-12 sm:p-16 flex flex-col items-center justify-center text-center">
          <div className="w-16 h-16 rounded-2xl bg-teal-500/12 text-teal-400 flex items-center justify-center mb-4">
            <FolderClock className="w-8 h-8" />
          </div>
          <h3 className="text-xl font-semibold text-slate-100 mb-2">No recordings yet</h3>
          <p className="text-sm text-slate-400 max-w-sm mb-6 leading-relaxed">
            Jump into any meeting room and press the Record button — your finished WebM clips will appear right here for instant replay.
          </p>
          <Button
            onClick={() => setLocation("/dashboard")}
            className="bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold rounded-xl cursor-pointer"
          >
            Start a Meeting
          </Button>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {recordings.map((rec) => (
            <div
              key={rec.id}
              className="surface-panel rounded-2xl overflow-hidden border border-white/[0.08] hover:border-teal-500/35 transition-all group"
            >
              <button
                type="button"
                onClick={() => handlePlay(rec)}
                className="w-full aspect-video bg-gradient-to-br from-slate-900 to-slate-950 relative flex items-center justify-center cursor-pointer"
              >
                <div className="w-14 h-14 rounded-full bg-teal-500/20 border border-teal-400/40 flex items-center justify-center group-hover:scale-110 group-hover:bg-teal-500 transition-all">
                  <Play className="w-6 h-6 text-teal-300 group-hover:text-slate-950 ml-0.5 transition-colors" />
                </div>
                <span className="absolute bottom-2.5 right-2.5 bg-black/75 px-2 py-0.5 rounded font-mono text-[11px] text-slate-200">
                  {formatDuration(rec.duration)}
                </span>
              </button>
              <div className="p-4 space-y-3">
                <div>
                  <h3 className="font-semibold text-slate-100 truncate">{rec.meetingTitle}</h3>
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5">{rec.roomCode}</p>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {new Date(rec.createdAt).toLocaleDateString()}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {formatBytes(rec.sizeBytes)}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDownload(rec)}
                    className="h-8 rounded-lg text-xs border-white/12 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 mr-1.5" />
                    Download
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDelete(rec)}
                    className="h-8 w-8 p-0 text-slate-500 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
