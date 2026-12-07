import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Link, Route, Switch, useLocation } from "wouter";
import { Clapperboard, Home as HomeIcon, MessageCircle, Search, UserRound } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useEffect, useRef } from "react";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import AuthPage from "./pages/AuthPage";
import ProfilePage from "./pages/ProfilePage";
import AdminPage from "./pages/AdminPage";
import NotificationsPage from "@/pages/NotificationsPage";
import MessagesPage from "@/pages/MessagesPage";
import CreatorsPage from "@/pages/CreatorsPage";
import SearchPage from "@/pages/SearchPage";
import VideosPage from "@/pages/VideosPage";
import { InfoPages } from "@/pages/InfoPages";
import SettingsPage from "@/pages/SettingsPage";
import RecoveryOperatorPage from "@/pages/RecoveryOperatorPage";

function PresenceHeartbeat() {
  const me = trpc.auth.me.useQuery();
  const heartbeat = trpc.users.presenceHeartbeat.useMutation();
  useEffect(() => {
    if (!me.data) return;
    const sendHeartbeat = () => {
      if (document.visibilityState === "visible") heartbeat.mutate();
    };
    sendHeartbeat();
    const timer = window.setInterval(sendHeartbeat, 30_000);
    document.addEventListener("visibilitychange", sendHeartbeat);
    window.addEventListener("focus", sendHeartbeat);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sendHeartbeat);
      window.removeEventListener("focus", sendHeartbeat);
    };
  }, [me.data?.id, heartbeat.mutate]);
  return null;
}

function NativeNotificationBridge() {
  const me = trpc.auth.me.useQuery();
  const notifications = trpc.notifications.list.useQuery(undefined, { enabled: Boolean(me.data), refetchInterval: me.data ? 30_000 : false });
  const seen = useRef<Set<number> | null>(null);
  const serviceWorker = useRef<ServiceWorkerRegistration | null>(null);
  useEffect(() => {
    if (!("serviceWorker" in navigator) || window.location.protocol !== "https:") return;
    void navigator.serviceWorker.register("/sw.js").then(registration => { serviceWorker.current = registration; }).catch(error => console.warn("Service worker de notificações indisponível:", error));
  }, []);
  useEffect(() => {
    if (!me.data || !("Notification" in window) || Notification.permission !== "default") return;
    const promptKey = `theslap-notification-prompt-${me.data.id}`;
    if (sessionStorage.getItem(promptKey)) return;
    sessionStorage.setItem(promptKey, "1");
    void Notification.requestPermission().catch(error => console.warn("O navegador não permitiu solicitar notificações automaticamente:", error));
  }, [me.data?.id]);
  useEffect(() => {
    if (!notifications.data) return;
    const items = notifications.data;
    if (seen.current === null) { seen.current = new Set(items.map(item => item.id)); return; }
    for (const item of [...items].reverse()) {
      if (seen.current.has(item.id)) continue;
      seen.current.add(item.id);
      const title = item.actorName ?? "TheSlap";
      const body = `${item.actorUsername ? `@${item.actorUsername}` : "Alguém"} interagiu com você.`;
      const url = item.actorUsername ? `/u/${item.actorUsername}` : "/notifications";
      const bridge = (window as Window & { ReactNativeWebView?: { postMessage: (message: string) => void } }).ReactNativeWebView;
      if (bridge) {
        bridge.postMessage(JSON.stringify({ type: "notification", title, body, id: item.id }));
      } else if ("Notification" in window && Notification.permission === "granted") {
        const options = { body, tag: `theslap-${item.id}`, data: { url } };
        const show = async () => {
          try {
            const registration = serviceWorker.current ?? ("serviceWorker" in navigator ? await navigator.serviceWorker.ready : null);
            if (registration && "showNotification" in registration) await registration.showNotification(title, options);
            else new Notification(title, options);
          } catch (error) {
            console.warn("Não foi possível exibir a notificação do navegador:", error);
          }
        };
        void show();
      }
    }
    if (seen.current.size > 200) seen.current = new Set([...seen.current].slice(-100));
  }, [notifications.data]);
  return null;
}

function MobileDock() {
  const me = trpc.auth.me.useQuery();
  const [location] = useLocation();
  if (location.startsWith("/messages") || location.startsWith("/settings") || location.startsWith("/support/password-recovery")) return null;
  if (["/login", "/signup", "/forgot-password", "/404"].includes(location)) return null;
  const profileHref = me.data?.username ? `/u/${me.data.username}` : "/login";
  return <nav className="mobile-dock" aria-label="Navegação principal">
    <Link href="/" className={location === "/" ? "is-active" : ""} aria-label="Mural"><HomeIcon size={19} /><small>Mural</small></Link>
    <Link href="/videos" className={location === "/videos" ? "is-active" : ""} aria-label="Vídeos"><Clapperboard size={19} /><small>Vídeos</small></Link>
    <Link href="/search" className={location === "/search" ? "is-active" : ""} aria-label="Buscar"><Search size={19} /><small>Buscar</small></Link>
    <Link href={me.data ? "/messages" : "/login"} className={location.startsWith("/messages") ? "is-active" : ""} aria-label="Chat"><MessageCircle size={19} /><small>Chat</small></Link>
    <Link href={profileHref} className={location.startsWith("/u/") ? "is-active" : ""} aria-label="Perfil"><UserRound size={19} /><small>Perfil</small></Link>
  </nav>;
}

function Router() {
  return (
    <>
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/login"><AuthPage mode="login" /></Route>
      <Route path="/signup"><AuthPage mode="signup" /></Route>
      <Route path="/forgot-password"><AuthPage mode="forgot" /></Route>
      <Route path="/terms"><InfoPages /></Route>
      <Route path="/privacy"><InfoPages /></Route>
      <Route path="/support"><InfoPages /></Route>
      <Route path="/support/password-recovery" component={RecoveryOperatorPage} />
      <Route path="/settings" component={SettingsPage} />
      <Route path="/settings/:section" component={SettingsPage} />
      <Route path="/notifications" component={NotificationsPage} />
      <Route path="/search" component={SearchPage} />
      <Route path="/videos" component={VideosPage} />
      <Route path="/creators" component={CreatorsPage} />
      <Route path="/messages/group/:groupId" component={MessagesPage} />
      <Route path="/messages/:username" component={MessagesPage} />
      <Route path="/messages" component={MessagesPage} />
      <Route path="/u/:username" component={ProfilePage} />
      <Route path="/admin" component={AdminPage} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
    <MobileDock />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light" switchable>
        <TooltipProvider>
          <Toaster />
          <NativeNotificationBridge />
          <PresenceHeartbeat />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
