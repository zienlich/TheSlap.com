import { trpc } from "@/lib/trpc";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Heart, MessageCircle, Share2, Sparkles, Radio, LogOut, Bell, Shield, Send, Camera, Clapperboard, LoaderCircle, BadgeCheck, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { toast } from "sonner";
import { uploadMedia, type UploadedMedia } from "@/lib/media";
import ThemeSwitcher from "@/components/ThemeSwitcher";
import MentionText from "@/components/MentionText";

function initials(name: string) { return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase(); }
function when(date: Date) {
  try { return formatDistanceToNow(new Date(date), { addSuffix: true, locale: ptBR }); } catch { return "agora"; }
}
function formatLikeCount(value: number) {
  return value < 1_000 ? new Intl.NumberFormat("pt-BR").format(value) : new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value).replace("K", "k");
}

export function Header({ user }: { user: { name: string; username: string | null; role: string } | null }) {
  const [location, navigate] = useLocation();
  const utils = trpc.useUtils();
  const logout = trpc.auth.logout.useMutation({ onSuccess: async () => { await utils.auth.me.invalidate(); navigate("/"); } });
  const notifications = trpc.notifications.list.useQuery(undefined, { enabled: Boolean(user), refetchInterval: user ? 30_000 : false, refetchOnWindowFocus: true });
  const unreadCount = notifications.data?.filter(item => !item.readAt).length ?? 0;
  return <>
    <header className="masthead"><div className="masthead-inner mobile-account-header">
      <Link href="/" className="brand" aria-label="TheSlap 2.0 início"><span className="brand-spark"><Sparkles size={24} /></span><span>TheSlap<span className="brand-dot">.</span><small>2.0</small></span></Link>
      <div className="header-note"><span className="live-dot" /> SEU MURAL. SEU MOMENTO.</div>
      <div className="account-links">{user ? <><Link href={`/u/${user.username}`}>@{user.username}</Link>{user.role === "admin" && <Link href="/admin"><Shield size={14} /> ADM</Link>}<button onClick={() => logout.mutate()} aria-label="Sair"><LogOut size={16} /> Sair</button></> : <><Link href="/signup">Criar conta</Link><Link href="/login">Login</Link></>}</div>
      <div className="header-theme"><ThemeSwitcher user={user} /></div>
    </div></header>
    <nav className="main-nav" aria-label="Navegação principal"><div className="nav-inner"><Link href="/" className={location === "/" ? "nav-home" : ""}>Mural</Link><Link href="/creators" className={location === "/creators" ? "nav-home" : ""}>Programa de criadores</Link><Link href={user ? "/notifications" : "/login"} className={`nav-notifications ${location === "/notifications" ? "nav-home" : ""}`}><Bell size={15} /> Avisos{unreadCount > 0 && <span className="notification-nav-badge" aria-label={`${unreadCount} avisos não lidos`}>{unreadCount > 99 ? "99+" : unreadCount}</span>}</Link></div></nav>
  </>;
}

function Avatar({ name, image, small = false }: { name: string; image?: string | null; small?: boolean }) {
  return <span className={`avatar ${small ? "avatar-small" : ""}`}>{image ? <img src={image} alt="" /> : initials(name)}</span>;
}

export function PostCard({ post, signedIn, userId, onLogin }: { post: any; signedIn: boolean; userId?: number; onLogin: () => void }) {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const removeMine = trpc.posts.removeMine.useMutation({ onSuccess: async () => { await utils.feed.list.invalidate(); } });
  const comments = trpc.posts.listComments.useQuery({ postId: post.id }, { enabled: open });
  const like = trpc.posts.toggleLike.useMutation({ onSuccess: () => utils.feed.list.invalidate() });
  const comment = trpc.posts.comment.useMutation({ onSuccess: async () => { setText(""); await Promise.all([utils.posts.listComments.invalidate({ postId: post.id }), utils.feed.list.invalidate()]); } });
  const share = trpc.posts.share.useMutation({ onSuccess: async () => {
    const destination = post.media?.some((item: { mediaType: string }) => item.mediaType === "video") ? "/videos" : "/";
    const url = `${window.location.origin}${destination}#post-${post.id}`;
    try { await navigator.clipboard.writeText(url); }
    catch { /* O compartilhamento permanece registrado mesmo sem acesso à área de transferência. */ }
  } });
  return <article className="post-card" id={`post-${post.id}`}>
    <div className="post-top"><Link href={`/u/${post.username}`} className="post-author"><Avatar name={post.name} image={post.avatarUrl} /><span><strong>{post.name}{post.isVerified && <BadgeCheck className="verified-mark" size={13} aria-label="Conta verificada" />}</strong><small>@{post.username} <i>·</i> {when(post.createdAt)}</small></span></Link><span className="post-sticker">AGORA</span></div>
    <p className="post-content"><MentionText text={post.content} /></p>
    {post.media?.map((item: { id: number; url: string; mediaType: "image" | "video"; mimeType: string }) => <div className="post-media" key={item.id}>{item.mediaType === "image" ? <img src={item.url} alt="Imagem compartilhada em uma publicação" loading="lazy" /> : <video src={item.url} controls playsInline preload="metadata" aria-label="Vídeo compartilhado em uma publicação" />}</div>)}
    <div className="post-counts"><span><Heart size={13} /> {formatLikeCount(post.likes)} curtidas</span><button onClick={() => setOpen(!open)}>{post.comments} comentários</button></div>
    <div className="post-actions"><button className={post.liked ? "is-liked" : ""} onClick={() => signedIn ? like.mutate({ postId: post.id }) : onLogin()}><Heart size={17} fill={post.liked ? "currentColor" : "none"} /> Curtir</button><button onClick={() => setOpen(!open)}><MessageCircle size={17} /> Comentar</button><button onClick={() => signedIn ? share.mutate({ postId: post.id }) : onLogin()}><Share2 size={17} /> Compartilhar</button>{userId === post.authorId && <button className="danger-action" onClick={() => { if (window.confirm("Remover sua publicação do mural? Esta ação não pode ser desfeita pelo site.")) removeMine.mutate({ postId: post.id }); }} disabled={removeMine.isPending}><Trash2 size={16} /> Remover</button>}</div>
    {open && <section className="comment-panel"><div className="comment-list">{comments.data?.length ? comments.data.map(item => <div className="comment-row" key={item.id}><Avatar name={item.name ?? item.username ?? "Pessoa"} image={item.avatarUrl} small /><div><strong>{item.name ?? `@${item.username}`}</strong><p><MentionText text={item.content} /></p></div></div>) : <p className="empty-comments">Ainda não tem comentário. Puxe o papo.</p>}</div>{signedIn ? <form className="comment-form" onSubmit={event => { event.preventDefault(); if (text.trim()) comment.mutate({ postId: post.id, content: text.trim() }); }}><input value={text} onChange={event => setText(event.target.value)} maxLength={1000} placeholder="Comente ou mencione @usuário..." aria-label="Novo comentário" /><button disabled={comment.isPending || !text.trim()} aria-label="Enviar comentário"><Send size={17} /></button></form> : <Link className="comment-login" href="/login">Entre para comentar</Link>}</section>}
  </article>;
}

export default function Home() {
  const me = trpc.auth.me.useQuery();
  const feed = trpc.feed.list.useQuery({ section: "mural" }, { refetchInterval: 30_000, refetchOnWindowFocus: true });
  const authorIds = [...new Set(feed.data?.map(post => post.authorId) ?? [])];
  const creatorStatuses = trpc.feed.creatorStatuses.useQuery({ userIds: authorIds }, { enabled: authorIds.length > 0, refetchInterval: 5_000, refetchOnWindowFocus: true });
  const verifiedById = new Map((creatorStatuses.data ?? []).map(person => [person.id, person.isVerified]));
  const utils = trpc.useUtils();
  const [content, setContent] = useState("");
  const [collaboratorUsername, setCollaboratorUsername] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const mediaPickerRef = useRef<HTMLInputElement>(null);
  const [, navigate] = useLocation();
  useEffect(() => {
    if (!selectedFile) { setPreviewUrl(null); return; }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);
  const create = trpc.posts.create.useMutation({ onSuccess: async (result, variables) => { setContent(""); setCollaboratorUsername(""); setSelectedFile(null); if (result.collaboratorInvited) toast.success("Convite de colaboração enviado. A publicação aparecerá nos dois perfis após a aceitação."); await Promise.all([utils.feed.list.invalidate(), utils.notifications.list.invalidate()]); if ((variables.media ?? []).some(item => item.mediaType === "video")) navigate("/videos"); } });
  const publish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedFile && !content.trim()) return;
    let media: UploadedMedia[] = [];
    if (selectedFile) {
      setUploading(true);
      try { media = [await uploadMedia(selectedFile, "post")]; }
      catch (error) { toast.error(error instanceof Error ? error.message : "Falha no envio do arquivo."); setUploading(false); return; }
      setUploading(false);
    }
    create.mutate({ content: content.trim(), collaboratorUsername: collaboratorUsername.trim().replace(/^@+/, "") || undefined, media: media.map(({ objectKey, mediaType, mimeType, byteSize }) => ({ objectKey, mediaType, mimeType, byteSize })) });
  };
  const signedIn = Boolean(me.data);
  return <div className="site-shell"><Header user={me.data ?? null} />
    <main className="page-layout">
      <aside className="side-column left-column">
        <section className="widget right-now"><div className="widget-title"><Radio size={15} /> NO AR AGORA</div><div className="live-card"><span className="live-pulse" /><div><strong>O mural tá aberto</strong><p>Tem lugar pra sua próxima história.</p></div></div><div className="widget-divider" /><p className="widget-copy">Um cantinho pra compartilhar o que tá rolando, encontrar gente e deixar sua marca.</p><Link className="widget-link" href={signedIn ? `/u/${me.data?.username}` : "/signup"}>{signedIn ? "Ver meu perfil →" : "Criar meu perfil →"}</Link></section>
        <section className="widget side-note"><div className="widget-title"><Sparkles size={15} /> JEITO THE SLAP</div><p>Seja você, respeite geral e mantenha o mural divertido.</p><span className="sticker-burst">★</span></section>
      </aside>
      <section className="feed-column" id="feed">
        <div className="section-ribbon"><span>THE SLAP</span><strong>O mural de novidades</strong><span className="ribbon-tabs">● ●</span></div>
        {!signedIn && <section className="welcome-banner"><div className="welcome-spark">✦</div><div><span className="eyebrow">UM NOVO JEITO DE ESTAR POR PERTO</span><h1>O que tá rolando por aí?</h1><p>Compartilhe novidades, siga pessoas e faça parte do mural.</p></div><Link href="/signup" className="button-pop">Bora entrar <span>↗</span></Link></section>}
        {signedIn && <form className="composer" onSubmit={publish}>
          <Avatar name={me.data?.name ?? "Você"} image={me.data?.avatarUrl} />
          <div className="composer-main">
            <label htmlFor="new-post">Criar publicação</label>
            <textarea id="new-post" value={content} onChange={event => setContent(event.target.value)} maxLength={1000} placeholder={`No que você está pensando, ${me.data?.name?.split(" ")[0]}?`} rows={3} aria-label="Texto da publicação ou legenda" />
            <input className="collaborator-input" type="text" value={collaboratorUsername} onChange={event => setCollaboratorUsername(event.target.value.replace(/\s/g, ""))} maxLength={31} placeholder="Convidar colaborador: @usuário (opcional)" aria-label="Nome de usuário do colaborador" />
            <input ref={mediaPickerRef} className="visually-hidden" type="file" accept="image/*,video/*" aria-label="Escolher foto ou vídeo da galeria do dispositivo" onChange={event => { const file = event.currentTarget.files?.[0]; if (file) setSelectedFile(file); event.currentTarget.value = ""; }} />
            {selectedFile && <div className="composer-media-preview">{selectedFile.type.startsWith("video/") ? <video src={previewUrl ?? undefined} controls playsInline aria-label="Prévia do vídeo anexado" /> : <img src={previewUrl ?? undefined} alt="Prévia da foto anexada" />}<div><span>{selectedFile.name} · {(selectedFile.size / 1024 / 1024).toFixed(1)} MB</span><button type="button" onClick={() => setSelectedFile(null)} aria-label="Remover mídia anexada"><Trash2 size={15} /> Remover</button></div></div>}
            <div className="composer-footer"><button className="composer-media-button" type="button" onClick={() => mediaPickerRef.current?.click()}><Camera size={17} /> Foto/vídeo</button><button className="button-pop" disabled={create.isPending || uploading || (!selectedFile && !content.trim())}>{create.isPending || uploading ? <LoaderCircle className="spin" size={16} /> : <Send size={16} />} {uploading ? "Enviando…" : "Publicar"}</button></div>
          </div>
        </form>}
        <div className="feed-heading"><h2>AS ÚLTIMAS</h2><span><Clapperboard size={14} /> novidade em movimento</span></div>
        {feed.isLoading && <div className="loading-card"><LoaderCircle className="spin" /> Carregando o mural…</div>}
        {feed.error && <div className="loading-card error-card">Não foi possível carregar o mural. <button onClick={() => feed.refetch()}>Tentar de novo</button></div>}
        {!feed.isLoading && !feed.error && feed.data?.length === 0 && <section className="empty-feed"><div className="empty-icon"><Sparkles size={27} /></div><h3>Seu mural começa aqui</h3><p>Quando alguém compartilhar um texto ou uma foto, ela aparece aqui. Os vídeos ficam na área Vídeos.</p>{!signedIn && <Link href="/signup" className="button-pop">Criar conta</Link>}</section>}
        <div className="posts-list">{feed.data?.map(post => <PostCard key={post.id} post={verifiedById.has(post.authorId) ? { ...post, isVerified: verifiedById.get(post.authorId) ?? false } : post} signedIn={signedIn} userId={me.data?.id} onLogin={() => navigate("/login")} />)}</div>
      </section>
      <aside className="side-column right-column" id="descobrir">
        <section className="widget discover-widget"><div className="widget-title"><Sparkles size={15} /> ESPAÇO CRIATIVO</div><div className="creative-art"><span className="art-star star-a">✦</span><span className="art-star star-b">✳</span><span className="art-orbit">THE<br />NOW</span><span className="art-caption">SEU MOMENTO<br />MERECE UM POST</span></div><p>Um mural feito pra boas histórias, descobertas e ideias.</p></section>
        <section className="widget join-widget"><div className="widget-title"><Bell size={15} /> FICA POR DENTRO</div>{signedIn ? <><p>Seu espaço já tá pronto. Conta pra gente o que você tá fazendo.</p><Link href={`/u/${me.data?.username}`} className="widget-link">Abrir meu perfil →</Link></> : <><p>Monte seu perfil e acompanhe as novidades de quem você segue.</p><Link href="/signup" className="button-pop compact">Fazer meu perfil</Link></>}</section>
      </aside>
    </main>
    <footer className="site-footer" id="sobre"><span>TheSlap<span className="brand-dot">.</span> 2.0</span><span>Uma rede nova com energia de outros tempos.</span>{signedIn && <Link href="/creators">Programa de Criadores</Link>}<Link href="/terms">Termos</Link><Link href="/privacy">Privacidade</Link><Link href="/support">Suporte</Link><Link href="/signup">Junte-se ao mural</Link></footer>
  </div>;
}
