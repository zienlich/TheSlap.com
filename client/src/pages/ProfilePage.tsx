import { trpc } from "@/lib/trpc";
import { uploadMedia } from "@/lib/media";
import { ArrowLeft, LoaderCircle, UserRound, UserPlus, UserCheck, Sparkles, Camera, Save, X, BadgeCheck, MessageCircle, Settings } from "lucide-react";
import { useRef, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { toast } from "sonner";
import MentionText from "@/components/MentionText";

const formatCount = (value: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(value);
const formatFollowerCount = (value: number) => value < 1_000 ? formatCount(value) : new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value).replace("K", "k");

export default function ProfilePage() {
  const { username = "" } = useParams<{ username: string }>();
  const [, navigate] = useLocation();
  const profile = trpc.users.profile.useQuery({ username });
  const liveStatus = trpc.users.liveStatus.useQuery({ username }, { enabled: username.length >= 3, refetchInterval: 5_000, refetchOnWindowFocus: true });
  const me = trpc.auth.me.useQuery();
  const utils = trpc.useUtils();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [bio, setBio] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const refreshProfile = async (newUsername = username) => { await Promise.all([utils.auth.me.invalidate(), utils.users.profile.invalidate({ username }), utils.users.profile.invalidate({ username: newUsername })]); };
  const follow = trpc.users.toggleFollow.useMutation({ onSuccess: async () => { await Promise.all([utils.users.following.invalidate(), utils.users.profile.invalidate({ username }), utils.users.liveStatus.invalidate({ username }), ...(me.data?.username ? [utils.users.liveStatus.invalidate({ username: me.data.username })] : [])]); } });
  const update = trpc.users.updateProfile.useMutation({ onSuccess: async () => { const old = username; const next = handle.toLowerCase(); setEditing(false); await Promise.all([utils.auth.me.invalidate(), utils.users.profile.invalidate({ username: old }), utils.users.profile.invalidate({ username: next })]); if (next !== old) navigate(`/u/${next}`); } });
  const startEdit = () => { if (!profile.data) return; setName(profile.data.name); setHandle(profile.data.username ?? ""); setBio(profile.data.bio ?? ""); setEditing(true); };
  const changePhoto = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try { await uploadMedia(file, "avatar"); await refreshProfile(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível enviar a foto."); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  if (profile.isLoading) return <div className="profile-loading"><LoaderCircle className="spin" /> Carregando perfil…</div>;
  if (profile.error || !profile.data) return <main className="profile-screen"><Link href="/" className="auth-back"><ArrowLeft size={17} /> Voltar ao mural</Link><section className="empty-feed"><h1>Perfil não encontrado</h1><p>Esse endereço pode ter mudado ou ainda não existir.</p></section></main>;
  const person = { ...profile.data, ...liveStatus.data };
  const self = me.data?.id === person.id;
  return <div className="site-shell">
    <header className="masthead"><div className="masthead-inner"><Link href="/" className="brand"><span className="brand-spark"><Sparkles size={24} /></span><span>TheSlap<span className="brand-dot">.</span><small>2.0</small></span></Link><Link href="/" className="account-links back-short"><ArrowLeft size={15} /> Mural</Link></div></header>
    <main className="profile-screen">
      <div className="section-ribbon"><span>PERFIL</span><strong>Espaço de {person.name}</strong></div>
      <section className="profile-card"><div className="profile-avatar-wrap"><div className="profile-avatar">{person.avatarUrl ? <img src={person.avatarUrl} alt={`Foto de ${person.name}`} /> : <span>{person.name.slice(0, 1).toUpperCase()}</span>}</div>{self && <><button className="photo-edit" aria-label="Alterar foto do perfil" onClick={() => fileRef.current?.click()} disabled={uploading}>{uploading ? <LoaderCircle className="spin" size={15} /> : <Camera size={15} />}</button><input ref={fileRef} className="file-hidden" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={event => changePhoto(event.target.files?.[0])} /></>}</div>
        <div className="profile-main"><div className="eyebrow">@{person.username}</div><h1>{person.name}{person.isVerified && <BadgeCheck className="verified-mark verified-large" size={20} aria-label="Conta verificada" />}</h1><p>{person.bio || "Ainda não escreveu uma bio. Esse perfil tá só começando."}</p><div className="profile-stats"><span><strong>{formatCount(person.posts)}</strong> posts</span><span><strong>{formatFollowerCount(person.followers)}</strong> seguidores</span><span><strong>{formatFollowerCount(person.following)}</strong> seguindo</span></div></div>
        {self ? <><button className="button-pop" onClick={startEdit}><UserRound size={16} /> Editar perfil</button><Link className="button-pop" href="/settings" aria-label="Configurações"><Settings size={16}/> Configurações</Link></> : me.data ? <button className="button-pop" disabled={follow.isPending} onClick={() => follow.mutate({ userId: person.id })}>{person.isFollowing ? <><UserCheck size={16} /> Seguindo</> : <><UserPlus size={16} /> Seguir</>}</button> : <Link href="/login" className="button-pop"><UserPlus size={16} /> Seguir</Link>}{!self && !person.isBot && me.data && <Link href={`/messages/${person.username}`} className="button-pop profile-message-link"><MessageCircle size={16} /> Mensagem</Link>}
      </section>
      {editing && <form className="profile-edit-card" onSubmit={event => { event.preventDefault(); update.mutate({ name, username: handle.toLowerCase(), bio }); }}><div className="edit-title"><strong>Editar seu perfil</strong><button type="button" onClick={() => setEditing(false)} aria-label="Fechar"><X size={17} /></button></div><label>Nome<input value={name} onChange={event => setName(event.target.value)} required minLength={2} maxLength={60} /></label><label>Nome de usuário<input value={handle} onChange={event => setHandle(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))} required minLength={3} maxLength={30} pattern="[a-z0-9_]{3,30}" /></label><label>Biografia<textarea value={bio} onChange={event => setBio(event.target.value)} maxLength={240} rows={3} /></label><div className="edit-footer"><span>{bio.length}/240</span><button className="button-pop" disabled={update.isPending}>{update.isPending ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />} Salvar</button></div>{update.error && <p className="form-alert">{update.error.message}</p>}</form>}
      <div className="profile-feed-title"><h2>PUBLICAÇÕES</h2><span>{person.activity.length} recentes</span></div>{person.activity.length ? <section className="profile-activity">{person.activity.map(post => <article key={post.id} className="post-card profile-post"><div className="profile-post-date">{new Date(post.createdAt).toLocaleDateString("pt-BR")}</div>{post.authorId !== person.id && <p className="collab-origin">Publicado originalmente por {post.authorUsername ? <Link href={`/u/${post.authorUsername}`}>@{post.authorUsername}</Link> : post.authorName ?? "outro perfil"}</p>}{post.content && <p className="post-content"><MentionText text={post.content} /></p>}{post.collaborators.length > 0 && <p className="collab-credit">Em collab com {post.collaborators.map((collaborator, index) => <span key={collaborator.userId}>{index > 0 ? ", " : ""}{collaborator.username ? <Link href={`/u/${collaborator.username}`}>@{collaborator.username}</Link> : collaborator.name ?? "colaborador"}</span>)}</p>}{post.media.map(item => <div className="post-media" key={item.id}>{item.mediaType === "image" ? <img src={item.url} alt="Imagem da publicação" loading="lazy" /> : <video src={item.url} controls playsInline preload="metadata" />}</div>)}</article>)}</section> : <section className="empty-feed profile-empty"><div className="empty-icon"><UserRound size={26} /></div><h2>O mural de @{person.username}</h2><p>Ainda não há novidades públicas nesse perfil.</p></section>}
    </main>
  </div>;
}
