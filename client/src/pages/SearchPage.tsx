import { trpc } from "@/lib/trpc";
import { ArrowLeft, BadgeCheck, LoaderCircle, Search, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "wouter";

function SearchAvatar({ name, imageUrl }: { name: string; imageUrl: string | null }) {
  return <span className="avatar avatar-small">{imageUrl ? <img src={imageUrl} alt="" /> : name.trim().slice(0, 1).toUpperCase()}</span>;
}

export default function SearchPage() {
  const [term, setTerm] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timeout = window.setTimeout(() => setQuery(term.trim()), 250);
    return () => window.clearTimeout(timeout);
  }, [term]);
  const normalizedTerm = term.trim();
  const settled = normalizedTerm.length >= 2 && normalizedTerm === query;
  const results = trpc.users.search.useQuery({ query: query.length >= 2 ? query : "xx" }, {
    enabled: query.length >= 2,
    refetchInterval: query.length >= 2 ? 5_000 : false,
    refetchOnWindowFocus: true,
  });

  return <div className="site-shell">
    <header className="masthead"><div className="masthead-inner">
      <Link href="/" className="brand" aria-label="TheSlap 2.0 início"><span className="brand-spark"><Sparkles size={24} /></span><span>TheSlap<span className="brand-dot">.</span><small>2.0</small></span></Link>
      <Link href="/" className="account-links back-short"><ArrowLeft size={15} /> Mural</Link>
    </div></header>
    <main className="search-screen">
      <section className="user-search-card search-page-card" aria-label="Buscar pessoas">
        <div className="search-page-heading"><div><span className="eyebrow">ENCONTRE SUA GALERA</span><h1>Buscar pessoas</h1><p>Procure pelo nome ou pelo @usuário.</p></div><Search size={24} aria-hidden="true" /></div>
        <div className="user-search-field"><Search size={17} aria-hidden="true" /><input type="search" value={term} onChange={event => setTerm(event.target.value)} placeholder="Nome ou @usuário…" aria-label="Buscar por nome ou nome de usuário" autoComplete="off" /></div>
        <div className="user-search-results" aria-live="polite">
          {normalizedTerm.length < 2 ? <p className="user-search-message">Digite pelo menos 2 caracteres para pesquisar.</p> : !settled || results.isFetching ? <p className="user-search-message"><LoaderCircle className="spin" size={15} /> Buscando pessoas…</p> : results.isError ? <p className="user-search-message error">Não foi possível buscar usuários. Tente novamente.</p> : results.data?.length ? results.data.map(person => {
            const displayName = person.name ?? person.username ?? "Pessoa";
            return <Link key={person.id} href={`/u/${person.username}`} className="user-search-result"><SearchAvatar name={displayName} imageUrl={person.avatarUrl} /><span className="user-search-result-text"><strong>{displayName}{person.isVerified && <BadgeCheck className="verified-mark" size={13} aria-label="Conta verificada" />}</strong><small>@{person.username}</small></span><span className="user-search-open">Ver perfil →</span></Link>;
          }) : <p className="user-search-message">Nenhum usuário encontrado.</p>}
        </div>
      </section>
    </main>
  </div>;
}
