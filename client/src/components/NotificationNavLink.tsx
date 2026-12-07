import { Bell } from "lucide-react";
import { Link, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";

export function NotificationNavLink() {
  const me = trpc.auth.me.useQuery();
  const notices = trpc.notifications.list.useQuery(undefined, { enabled: Boolean(me.data), refetchInterval: me.data ? 30_000 : false, refetchOnWindowFocus: true });
  const [location] = useLocation();
  const unreadCount = notices.data?.filter(item => !item.readAt).length ?? 0;
  return <Link href={me.data ? "/notifications" : "/login"} className={`nav-notifications ${location === "/notifications" ? "nav-home" : ""}`}><Bell size={15} /> Avisos{unreadCount > 0 && <span className="notification-nav-badge" aria-label={`${unreadCount} avisos não lidos`}>{unreadCount > 99 ? "99+" : unreadCount}</span>}</Link>;
}
