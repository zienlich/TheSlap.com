import { trpc } from "@/lib/trpc";
import { useLocation, Link } from "wouter";
import { Clapperboard, LoaderCircle, Video } from "lucide-react";
import { Header, PostCard } from "@/pages/Home";

export default function VideosPage() {
  const me = trpc.auth.me.useQuery();
  const feed = trpc.feed.list.useQuery({ section: "videos" }, { refetchInterval: 30_000, refetchOnWindowFocus: true });
  const authorIds = [...new Set(feed.data?.map(post => post.authorId) ?? [])];
  const creatorStatuses = trpc.feed.creatorStatuses.useQuery({ userIds: authorIds }, { enabled: authorIds.length > 0, refetchInterval: 5_000, refetchOnWindowFocus: true });
  const verifiedById = new Map((creatorStatuses.data ?? []).map(person => [person.id, person.isVerified]));
  const [, navigate] = useLocation();
  const signedIn = Boolean(me.data);

  return <div className="site-shell">
    <Header user={me.data ?? null} />
    <main className="video-page">
      <div className="section-ribbon"><span>THE SLAP</span><strong>Vídeos da comunidade</strong><span className="ribbon-tabs"><Clapperboard size={14} /></span></div>
      <section className="video-intro">
        <div className="video-intro-icon"><Video size={24} /></div>
        <div><span className="eyebrow">SÓ VÍDEOS</span><h1>Vídeos</h1><p>Um espaço separado para assistir às publicações em vídeo da comunidade.</p></div>
        <Link href="/" className="button-pop">Compartilhar vídeo</Link>
      </section>
      {feed.isLoading && <div className="loading-card"><LoaderCircle className="spin" /> Carregando vídeos…</div>}
      {feed.error && <div className="loading-card error-card">Não foi possível carregar os vídeos. <button onClick={() => feed.refetch()}>Tentar de novo</button></div>}
      {!feed.isLoading && !feed.error && feed.data?.length === 0 && <section className="empty-feed"><div className="empty-icon"><Video size={27} /></div><h2>Nenhum vídeo por aqui ainda</h2><p>Quando alguém compartilhar um vídeo, ele vai aparecer nesta área.</p><Link href="/" className="video-back-link">Voltar ao Mural</Link></section>}
      <div className="posts-list">{feed.data?.map(post => <PostCard key={post.id} post={verifiedById.has(post.authorId) ? { ...post, isVerified: verifiedById.get(post.authorId) ?? false } : post} signedIn={signedIn} userId={me.data?.id} onLogin={() => navigate("/login")} />)}</div>
    </main>
  </div>;
}
