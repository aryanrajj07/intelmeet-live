import { useState } from "react";
import { useGetMe, getGetMeQueryKey } from "@workspace/api-client-react";
import { User, Mail, Calendar, Check } from "lucide-react";
import { format } from "date-fns";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { avatarColorFor } from "@/lib/demo-store";
import { useToast } from "@/hooks/use-toast";

export default function Profile() {
  const { user: authUser, isFirebaseAuth, isDemo, hasBackend, updateProfileName } = useAuth();
  const { toast } = useToast();
  const useApi = !isFirebaseAuth && hasBackend && !isDemo;

  const { data: apiUser, isLoading } = useGetMe({
    query: { queryKey: getGetMeQueryKey(), enabled: useApi },
  });

  const user = useApi ? apiUser : authUser;
  const [nameDraft, setNameDraft] = useState(user?.name || "");
  const [saved, setSaved] = useState(false);

  if (useApi && isLoading) {
    return (
      <div className="space-y-4 animate-pulse max-w-2xl">
        <div className="h-8 w-48 bg-white/[0.06] rounded-xl" />
        <div className="h-56 bg-white/[0.04] rounded-2xl" />
      </div>
    );
  }

  if (!user) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameDraft.trim()) return;
    updateProfileName(nameDraft.trim());
    setSaved(true);
    toast({ title: "Display name updated", description: "You'll appear as this name in rooms." });
    setTimeout(() => setSaved(false), 1800);
  };

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-50">Profile</h1>
        <p className="text-sm text-slate-400 mt-1">
          Manage how you appear in video calls, chat messages, and emoji reactions.
        </p>
      </div>

      <div className="surface-panel p-6 sm:p-8 border border-white/[0.08] rounded-2xl space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
          <div
            className={`w-20 h-20 rounded-2xl flex items-center justify-center text-3xl font-display font-bold shrink-0 shadow-lg overflow-hidden ${avatarColorFor(
              user.name
            )}`}
          >
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              user.name.charAt(0).toUpperCase()
            )}
          </div>

          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-50">{user.name}</h2>
            <p className="text-sm text-slate-400 flex items-center gap-2">
              <Mail className="w-4 h-4 text-teal-400" />
              {user.email}
            </p>
            {isFirebaseAuth ? (
              <span className="inline-flex items-center mt-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[11px] font-medium">
                Connected with Google
              </span>
            ) : isDemo ? (
              <span className="inline-flex items-center mt-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[11px] font-medium">
                Local Browser Profile
              </span>
            ) : null}
          </div>
        </div>

        <form onSubmit={handleSave} className="pt-5 border-t border-white/[0.07] space-y-4">
          <div className="space-y-2">
            <Label htmlFor="displayName" className="text-slate-300">
              Meeting Display Name
            </Label>
            <div className="flex gap-2.5">
              <Input
                id="displayName"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className="h-11 bg-white/[0.04] border-white/10 rounded-xl focus-visible:ring-teal-500/60"
              />
              <Button
                type="submit"
                className="h-11 px-5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold cursor-pointer"
              >
                {saved ? (
                  <>
                    <Check className="w-4 h-4 mr-1.5" />
                    Saved
                  </>
                ) : (
                  "Save"
                )}
              </Button>
            </div>
          </div>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-5 border-t border-white/[0.07]">
          <div>
            <p className="text-xs text-slate-500 flex items-center gap-1.5 mb-1">
              <User className="w-3.5 h-3.5" />
              Account ID
            </p>
            <p className="font-mono text-xs text-slate-300 break-all">{user.id}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500 flex items-center gap-1.5 mb-1">
              <Calendar className="w-3.5 h-3.5" />
              Joined
            </p>
            <p className="text-sm text-slate-200">
              {format(new Date(user.createdAt), "MMMM d, yyyy")}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
