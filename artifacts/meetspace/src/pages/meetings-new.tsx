import { useState } from "react";
import { useLocation } from "wouter";
import { useCreateMeeting } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Video, Calendar, Clock, ArrowLeft, Sparkles } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { createLocalMeeting } from "@/lib/demo-store";
import { createCloudMeeting } from "@/lib/firestore-meetings";

export default function NewMeeting() {
  const [title, setTitle] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [scheduledTime, setScheduledTime] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { user, isFirebaseAuth, isDemo, hasBackend, enterDemo } = useAuth();
  const createMeeting = useCreateMeeting();
  const useApi = !isFirebaseAuth && hasBackend && !isDemo;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let combinedDateTime: string | undefined;
    if (scheduledAt && scheduledTime) {
      combinedDateTime = new Date(`${scheduledAt}T${scheduledTime}`).toISOString();
    } else if (scheduledAt) {
      combinedDateTime = new Date(`${scheduledAt}T10:00`).toISOString();
    }

    if (isFirebaseAuth && user) {
      setSubmitting(true);
      try {
        const meeting = await createCloudMeeting(
          { uid: user.id, displayName: user.name, photoURL: user.avatarUrl || "" },
          title,
          combinedDateTime || null
        );
        if (combinedDateTime) {
          toast({
            title: "Meeting scheduled!",
            description: `Share code ${meeting.roomCode} with attendees.`,
          });
          setLocation(`/meetings/${meeting.roomCode}`);
        } else {
          setLocation(`/room/${meeting.roomCode}`);
        }
      } catch {
        toast({
          title: "Could not create meeting",
          description: "Please try again.",
          variant: "destructive",
        });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!useApi) {
      const host = user || enterDemo("Guest Host");
      const meeting = createLocalMeeting({
        title,
        scheduledAt: combinedDateTime,
        host,
      });
      if (combinedDateTime) {
        toast({
          title: "Meeting scheduled",
          description: `Room code ${meeting.roomCode} is ready to share.`,
        });
        setLocation(`/meetings/${meeting.id}`);
      } else {
        setLocation(`/room/${meeting.roomCode}`);
      }
      return;
    }

    createMeeting.mutate(
      { data: { title, scheduledAt: combinedDateTime } },
      {
        onSuccess: (meeting) => {
          if (combinedDateTime) {
            toast({
              title: "Meeting scheduled",
              description: "Your meeting has been scheduled successfully.",
            });
            setLocation(`/meetings/${meeting.id}`);
          } else {
            setLocation(`/room/${meeting.roomCode}`);
          }
        },
        onError: () => {
          toast({
            title: "Failed to create meeting",
            description: "An error occurred. Please try again.",
            variant: "destructive",
          });
        },
      }
    );
  };

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <button
        type="button"
        onClick={() => setLocation("/dashboard")}
        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Dashboard
      </button>

      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-50">New Meeting</h1>
        <p className="text-sm text-slate-400 mt-1">
          Start a live room immediately or schedule one with a shareable invite link.
        </p>
      </div>

      <div className="surface-panel p-6 sm:p-8 border border-white/[0.08] rounded-2xl">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="title" className="text-sm font-semibold text-slate-200">
              Meeting Title
            </Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Weekly Design Sync, Demo Walkthrough"
              required
              className="h-12 text-base bg-white/[0.04] border-white/10 rounded-xl focus-visible:ring-teal-500/60"
            />
          </div>

          <div className="space-y-2">
            <span className="text-xs text-slate-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Quick suggestions
            </span>
            <div className="flex flex-wrap gap-2">
              {["Team Standup", "Product Demo", "Design Review", "Coffee Chat ☕"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTitle(preset)}
                  className="px-3 py-1 rounded-full bg-white/[0.05] hover:bg-teal-500/15 hover:text-teal-300 text-xs text-slate-300 transition-colors cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-5 border-t border-white/[0.07] space-y-4">
            <h3 className="text-sm font-semibold text-slate-200">
              Schedule for later <span className="text-slate-500 font-normal">(optional)</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="date" className="flex items-center gap-2 text-slate-300 text-xs">
                  <Calendar className="w-3.5 h-3.5 text-teal-400" /> Date
                </Label>
                <Input
                  id="date"
                  type="date"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="h-11 bg-white/[0.04] border-white/10 rounded-xl focus-visible:ring-teal-500/60"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="time" className="flex items-center gap-2 text-slate-300 text-xs">
                  <Clock className="w-3.5 h-3.5 text-teal-400" /> Time
                </Label>
                <Input
                  id="time"
                  type="time"
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="h-11 bg-white/[0.04] border-white/10 rounded-xl focus-visible:ring-teal-500/60"
                />
              </div>
            </div>
          </div>

          <div className="pt-4 flex flex-col-reverse sm:flex-row justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLocation("/dashboard")}
              className="h-11 rounded-xl border-white/12 bg-transparent hover:bg-white/[0.05] cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting || createMeeting.isPending}
              className="h-11 px-6 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold cursor-pointer"
            >
              <Video className="w-4 h-4 mr-2" />
              {submitting ? "Creating..." : scheduledAt ? "Schedule Meeting" : "Start Meeting Now"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
