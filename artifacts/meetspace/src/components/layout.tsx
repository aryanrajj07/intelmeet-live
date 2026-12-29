import { ReactNode, useState } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { BrandLogo } from "@/components/brand-logo";
import { GoogleSignInButton } from "@/components/google-button";
import {
  LayoutDashboard,
  FolderClock,
  User,
  LogOut,
  Plus,
  Menu,
  X,
  Home,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { avatarColorFor, createLocalMeeting } from "@/lib/demo-store";
import { createCloudMeeting } from "@/lib/firestore-meetings";

export function AppLayout({ children }: { children: ReactNode }) {
  const [location, setLocation] = useLocation();
  const {
    logout,
    user,
    isFirebaseAuth,
    isDemo,
    enterDemo,
    signInWithGoogle,
    signingInGoogle,
  } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/recordings", label: "Recordings", icon: FolderClock },
    { href: "/profile", label: "Profile", icon: User },
  ];

  const handleQuickStart = async () => {
    setMobileOpen(false);
    if (isFirebaseAuth && user) {
      const created = await createCloudMeeting(
        { uid: user.id, displayName: user.name, photoURL: user.avatarUrl || "" },
        "Instant Video Meeting"
      );
      setLocation(`/room/${created.roomCode}`);
      return;
    }
    const activeUser = user || enterDemo("Guest Host");
    const meeting = createLocalMeeting({ title: "Instant Video Meeting", host: activeUser });
    setLocation(`/room/${meeting.roomCode}`);
  };

  const displayName = user?.name || "Guest Host";
  const initials = displayName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex min-h-screen bg-background text-foreground font-sans selection:bg-teal-500/30 selection:text-teal-50">
      {/* Desktop Sidebar */}
      <aside className="w-64 border-r border-white/[0.07] bg-sidebar/95 backdrop-blur-xl hidden md:flex flex-col shrink-0 sticky top-0 h-screen">
        <div className="p-5 flex items-center justify-between">
          <Link href="/" className="hover:opacity-90 transition-opacity">
            <BrandLogo size="md" />
          </Link>
        </div>

        <div className="px-4 pb-4">
          <Button
            onClick={handleQuickStart}
            className="w-full bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold h-10 rounded-xl shadow-lg shadow-teal-950/40 cursor-pointer"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Instant Meeting
          </Button>
        </div>

        <nav className="flex-1 px-3 space-y-1">
          {navItems.map((item) => {
            const isActive =
              location === item.href ||
              (item.href === "/dashboard" && location.startsWith("/meetings"));
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? "bg-teal-500/15 text-teal-300 shadow-[inset_0_0_0_1px_rgba(20,184,166,0.28)]"
                    : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-100"
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}

          <Link
            href="/"
            className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-400 hover:bg-white/[0.05] hover:text-slate-100 transition-all"
          >
            <Home className="w-4 h-4" />
            Landing Page
          </Link>
        </nav>

        <div className="p-3.5 border-t border-white/[0.07] space-y-2.5">
          {isFirebaseAuth ? (
            <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-400/20 text-[11px] text-emerald-300 font-medium flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Google Account Synced
            </div>
          ) : isDemo ? (
            <GoogleSignInButton
              onClick={signInWithGoogle}
              loading={signingInGoogle}
              size="sm"
              variant="outline"
              label="Sign in with Google"
              className="w-full h-9 text-xs"
            />
          ) : null}

          <div className="flex items-center gap-2.5 px-2 py-1.5">
            {user?.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={displayName}
                className="w-8 h-8 rounded-full object-cover shrink-0 border border-white/10"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${avatarColorFor(
                  displayName
                )}`}
              >
                {initials}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-100 truncate">{displayName}</p>
              <p className="text-[11px] text-slate-500 truncate">
                {user?.email || "guest@intelmeet.demo"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            className="flex items-center gap-3 px-3.5 py-2 w-full rounded-xl text-sm font-medium text-slate-400 hover:bg-white/[0.05] hover:text-red-300 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="md:hidden sticky top-0 z-30 h-14 px-4 border-b border-white/[0.07] bg-sidebar/90 backdrop-blur-xl flex items-center justify-between">
          <Link href="/">
            <BrandLogo size="sm" />
          </Link>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={handleQuickStart}
              className="bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold h-8 px-3 rounded-lg text-xs"
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              Meet
            </Button>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="w-9 h-9 rounded-lg bg-white/[0.05] flex items-center justify-center text-slate-200"
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {mobileOpen && (
          <div className="md:hidden fixed inset-0 top-14 z-40 bg-background/95 backdrop-blur-xl p-4 space-y-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = location === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl text-base font-medium ${
                    isActive
                      ? "bg-teal-500/15 text-teal-300"
                      : "text-slate-300 hover:bg-white/[0.05]"
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-3 px-4 py-3 rounded-xl text-base font-medium text-slate-300 hover:bg-white/[0.05]"
            >
              <Home className="w-5 h-5" />
              Landing Page
            </Link>
            {!isFirebaseAuth && (
              <GoogleSignInButton
                onClick={async () => {
                  await signInWithGoogle();
                  setMobileOpen(false);
                }}
                loading={signingInGoogle}
                className="w-full h-11 mt-2"
              />
            )}
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                void logout();
              }}
              className="flex items-center gap-3 px-4 py-3 w-full rounded-xl text-base font-medium text-red-400 hover:bg-red-500/10"
            >
              <LogOut className="w-5 h-5" />
              Sign out
            </button>
          </div>
        )}

        <main className="flex-1 overflow-auto">
          <div className="p-5 sm:p-8 max-w-6xl mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
}
