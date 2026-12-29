import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useLogin } from "@workspace/api-client-react";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/brand-logo";
import { GoogleSignInButton, OpenInBrowserLink } from "@/components/google-button";
import { useToast } from "@/hooks/use-toast";
import { motion } from "framer-motion";
import { ArrowRight, Sparkles, AlertCircle } from "lucide-react";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [, setLocation] = useLocation();
  const {
    setToken,
    enterDemo,
    hasBackend,
    signInWithGoogle,
    signingInGoogle,
    authError,
    needsExternalBrowser,
    externalUrl,
  } = useAuth();
  const { toast } = useToast();
  const login = useLogin();

  const handleGoogleSignIn = async () => {
    const signedIn = await signInWithGoogle();
    if (signedIn) {
      toast({
        title: `Welcome, ${signedIn.name.split(" ")[0]}!`,
        description: "Signed in with Google — create or join meetings instantly.",
      });
      setLocation("/dashboard");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasBackend) {
      const derivedName = email.split("@")[0].replace(/[._-]/g, " ") || "Guest Host";
      const titled = derivedName.replace(/\b\w/g, (c) => c.toUpperCase());
      enterDemo(titled, email);
      setLocation("/dashboard");
      return;
    }

    login.mutate(
      { data: { email, password } },
      {
        onSuccess: (res) => {
          setToken(res.token, {
            id: res.user.id,
            name: res.user.name,
            email: res.user.email,
            avatarUrl: res.user.avatarUrl,
            createdAt: res.user.createdAt,
          });
          setLocation("/dashboard");
        },
        onError: () => {
          toast({
            title: "Login failed",
            description: "Please check your credentials and try again.",
            variant: "destructive",
          });
        },
      }
    );
  };

  const handleGuestEntry = () => {
    enterDemo("Guest Host");
    setLocation("/dashboard");
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background text-foreground p-5">
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-md space-y-6"
      >
        <div className="text-center space-y-3">
          <Link href="/" className="inline-flex justify-center">
            <BrandLogo size="lg" />
          </Link>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-50">
              Sign in to IntelMeet
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              One tap with Google to create and join live video meetings
            </p>
          </div>
        </div>

        <div className="surface-panel border border-white/10 p-6 sm:p-8 rounded-2xl space-y-5">
          {/* Primary 1-Click Google Sign-In */}
          <GoogleSignInButton
            onClick={handleGoogleSignIn}
            loading={signingInGoogle}
            size="lg"
            className="w-full h-12 text-sm"
            label="Continue with Google"
          />

          {authError && (
            <div
              role="alert"
              className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-3.5 text-xs text-amber-200 space-y-2.5"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                <span>{authError}</span>
              </div>
              {needsExternalBrowser && <OpenInBrowserLink url={externalUrl} className="w-full" />}
            </div>
          )}

          {!authError && needsExternalBrowser && (
            <OpenInBrowserLink url={externalUrl} className="w-full" />
          )}

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-white/[0.08]" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-[#111720] px-3 text-slate-500">or</span>
            </div>
          </div>

          {hasBackend && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email" className="text-slate-300">
                  Email
                </Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  required
                  className="h-11 bg-white/[0.04] border-white/10 rounded-xl focus-visible:ring-teal-500/60"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password" className="text-slate-300">
                  Password
                </Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="h-11 bg-white/[0.04] border-white/10 rounded-xl focus-visible:ring-teal-500/60"
                />
              </div>
              <Button
                type="submit"
                className="w-full h-11 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold cursor-pointer"
                disabled={login.isPending}
              >
                {login.isPending ? "Signing in..." : "Sign in with Email"}
                {!login.isPending && <ArrowRight className="w-4 h-4 ml-1.5" />}
              </Button>
            </form>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={handleGuestEntry}
            className="w-full h-11 rounded-xl border-white/12 bg-white/[0.03] hover:bg-white/[0.07] text-slate-100 font-medium cursor-pointer"
          >
            <Sparkles className="w-4 h-4 mr-2 text-amber-400" />
            Try Instant Guest Demo
          </Button>

          <div className="text-center text-sm text-slate-400 pt-1">
            Need a meeting right away?{" "}
            <Link href="/" className="text-teal-400 hover:text-teal-300 font-medium">
              Back to Home
            </Link>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
