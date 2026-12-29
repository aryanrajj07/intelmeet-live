import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { useEffect } from "react";

// Auth Context
import { AuthProvider, useAuth } from "@/hooks/use-auth";

// Pages
import Welcome from "@/pages/welcome";
import Login from "@/pages/login";
import Register from "@/pages/register";
import Dashboard from "@/pages/dashboard";
import NewMeeting from "@/pages/meetings-new";
import MeetingDetail from "@/pages/meeting-detail";
import Room from "@/pages/room";
import Recordings from "@/pages/recordings";
import Profile from "@/pages/profile";

// Layout
import { AppLayout } from "@/components/layout";

const queryClient = new QueryClient();

function WorkspaceRoute({ component: Component }: { component: React.ComponentType }) {
  const { isAuthenticated, authLoading, enterDemo, hasBackend } = useAuth();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      if (!hasBackend) {
        enterDemo("Guest Host");
      } else {
        setLocation("/login");
      }
    }
  }, [authLoading, isAuthenticated, hasBackend, enterDemo, setLocation]);

  if (authLoading || !isAuthenticated) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-teal-500/30 border-t-teal-400 animate-spin" />
      </div>
    );
  }

  return (
    <AppLayout>
      <Component />
    </AppLayout>
  );
}

function HomeRoute() {
  return <Welcome />;
}

function ScrollToTop() {
  const [location] = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [location]);
  return null;
}

function Router() {
  return (
    <>
      <ScrollToTop />
      <Switch>
        <Route path="/" component={HomeRoute} />
        <Route path="/login" component={Login} />
        <Route path="/register" component={Register} />
        <Route path="/room/:roomCode" component={Room} />
        <Route path="/dashboard" component={() => <WorkspaceRoute component={Dashboard} />} />
        <Route path="/meetings/new" component={() => <WorkspaceRoute component={NewMeeting} />} />
        <Route path="/meetings/:id" component={() => <WorkspaceRoute component={MeetingDetail} />} />
        <Route path="/recordings" component={() => <WorkspaceRoute component={Recordings} />} />
        <Route path="/profile" component={() => <WorkspaceRoute component={Profile} />} />
        <Route component={NotFound} />
      </Switch>
    </>
  );
}

function App() {
  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <AuthProvider>
            <Router />
          </AuthProvider>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
