import { trpc } from "@/lib/trpc";
import { ArrowLeft, Bell, BadgeCheck, UserPlus, LoaderCircle } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import MentionText from "@/components/MentionText";
import { useEffect, useRef } from "react";

const descriptions = {
  like: "curtiu uma das suas publicações",
  comment: "comentou em uma publicação sua",
  follow: "começou a seguir você",
  share: "compartilhou uma publicação sua",
  collab_invite: "convidou você para colaborar em uma publicação",
};

function NotificationAvatar({ name, imageUrl }: { name: string; imageUrl: string | null }) {
  return <span className="notification-avatar">{imageUrl ? <img src={imageUrl} alt={`Foto de ${name}`} /> : name.trim().slice(0, 1).toUpperCase()}</span>;
}

function FriendSuggestions() {
  const suggestions = trpc.users.suggestions.useQuery(undefined, { refetchInterval: 60_000, refetchOnWindowFocus: true });
  const utils = trpc.useUtils();
  const follow = trpc.users.toggleFollow.useMutation({
    onSuccess: async () => { await Promise.all([utils.users.suggestions.invalidate(), utils.users.following.invalidate(), utils.notifications.list.invalidate()]); },
    onError: error => toast.error(error.message),
  });
  return <section className="friend-suggestions-card" aria-label="Sugestões de amizade">
    <div className="friend-suggestions-heading"><div><strong>Talvez você conheça</strong><small>Encontre pessoas para acompanhar</small></div><UserPlus size={18} /></div>
    {suggestions.isLoading ? <p className="friend-suggestions-empty">Buscando sugestões…</p> : suggestions.error ? <p className="friend-suggestions-empty error">Não foi possível carregar sugestões.</p> : suggestions.data?.length ? <div className="friend-suggestions-list">{suggestions.data.map(person => <article className="friend-suggestion" key={person.id}>
      <Link href={`/u/${person.username}`} className="friend-suggestion-person"><span className="friend-suggestion-avatar">{person.avatarUrl ? <img src={person.avatarUrl} alt="" /> : (person.name ?? person.username ?? "P").slice(0, 1).toUpperCase()}</span><span className="friend-suggestion-copy"><strong>{person.name ?? `@${person.username}`}{person.isVerified && <BadgeCheck className="verified-mark" size={13} aria-label="Conta verificada" />}</strong><small>@{person.username}{person.mutualCount ? ` · ${person.mutualCount} conexão${person.mutualCount === 1 ? "" : "ões"} em comum` : ""}</small></span></Link>
      <button type="button" className="friend-suggestion-follow" onClick={() => follow.mutate({ userId: person.id })} disabled={follow.isPending}><UserPlus size={14} /> Seguir</button>
    </article>)}</div> : <p className="friend-suggestions-empty">Por enquanto não há novas sugestões.</p>}
  </section>;
}

export default function NotificationsPage() {
  const list = trpc.notifications.list.useQuery(undefined, { refetchInterval: 30_000, refetchOnWindowFocus: true });
  const utils = trpc.useUtils();
  const hasMarkedReadOnOpen = useRef(false);
  const markRead = trpc.notifications.markRead.useMutation({ onSuccess: async () => { await utils.notifications.list.invalidate(); }, onError: error => toast.error(error.message) });
  const followBack = trpc.users.toggleFollow.useMutation({ onSuccess: async () => { await Promise.all([utils.notifications.list.invalidate(), utils.users.suggestions.invalidate(), utils.users.following.invalidate()]); }, onError: error => toast.error(error.message) });
  const respondToCollaboration = trpc.posts.respondToCollaboration.useMutation({ onSuccess: async result => { toast.success(result.accepted ? "Collab aceita: a publicação agora aparece nos dois perfis." : "Convite de collab recusado."); await Promise.all([utils.notifications.list.invalidate(), utils.feed.list.invalidate()]); }, onError: error => toast.error(error.message) });
  useEffect(() => {
    if (list.isLoading || list.error || !list.data || hasMarkedReadOnOpen.current) return;
    hasMarkedReadOnOpen.current = true;
    if (list.data.some(item => !item.readAt)) markRead.mutate();
  }, [list.data, list.error, list.isLoading]);
  if (list.isLoading) return <div className="profile-loading"><LoaderCircle className="spin" /> Carregando notificações…</div>;
  if (list.error) return <main className="profile-screen"><Link href="/" className="auth-back"><ArrowLeft size={17} /> Voltar ao mural</Link><section className="empty-feed"><h1>Entre para ver suas notificações</h1><p>Faça login para acompanhar as novidades do seu perfil.</p><Link href="/login" className="button-pop">Entrar</Link></section></main>;
  const items = list.data ?? [];
  return <div className="site-shell"><header className="masthead"><div className="masthead-inner"><Link href="/" className="brand"><span className="brand-spark"><Bell size={20} /></span><span>TheSlap<span className="brand-dot">.</span><small>2.0</small></span></Link><Link href="/" className="account-links back-short"><ArrowLeft size={15} /> Mural</Link></div></header><main className="profile-screen"><div className="section-ribbon"><span>ALERTAS</span><strong>Suas notificações</strong></div><FriendSuggestions />{items.length ? <section className="notification-list">{items.map(item => {
    const platformNotice = item.isPlatformNotice;
    const text = item.type in descriptions ? descriptions[item.type as keyof typeof descriptions] : null;
    const actorName = item.actorName ?? item.actorUsername ?? "Alguém";
    return <article className={`notification-card ${item.readAt ? "read" : "unread"}`} key={item.id}>
      {platformNotice ? <span className="notification-avatar notification-platform-avatar"><Bell size={18} aria-hidden="true" /></span> : <NotificationAvatar name={actorName} imageUrl={item.actorAvatarUrl} />}
      <div className="notification-copy">
        <p>{platformNotice ? <><strong>{actorName}</strong> <BadgeCheck className="verified-mark" size={15} aria-label="Plataforma verificada" />{item.message && <><br /><span><MentionText text={item.message} /></span></>}</> : <><Link href={item.actorUsername ? `/u/${item.actorUsername}` : "/"}>{actorName}</Link> {item.message ? <MentionText text={item.message} /> : `${text}.`}</>}</p>
        <small>{new Date(item.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</small>
      </div>
      {!platformNotice && item.type === "follow" && !item.isFollowingActor && <button type="button" className="notification-follow-back" onClick={() => followBack.mutate({ userId: item.actorId })} disabled={followBack.isPending}><UserPlus size={14} /> Seguir de volta</button>}
      {item.type === "collab_invite" && item.collaborationStatus === "pending" && <div className="collab-notification-actions"><button type="button" onClick={() => item.postId && respondToCollaboration.mutate({ postId: item.postId, accept: true })} disabled={respondToCollaboration.isPending}>Aceitar como collab</button><button type="button" className="danger-action" onClick={() => item.postId && respondToCollaboration.mutate({ postId: item.postId, accept: false })} disabled={respondToCollaboration.isPending}>Recusar</button></div>}
      {!item.readAt && <span className="notification-new" aria-label="Não lida" />}
    </article>;
  })}</section> : <section className="empty-feed"><div className="empty-icon"><Bell size={25} /></div><h2>Por enquanto, tudo tranquilo</h2><p>Quando alguém interagir com você, o aviso vai aparecer aqui.</p></section>}</main></div>;
}
