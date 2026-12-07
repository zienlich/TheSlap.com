import { ArrowLeft, BadgeCheck, Clock3, Eye, Headset, Instagram, LoaderCircle, Megaphone, Music2, Sparkles, Users, Youtube } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Link } from "wouter";
import { NotificationNavLink } from "@/components/NotificationNavLink";

const platforms = [
  { name: "Instagram", icon: Instagram, className: "creator-instagram" },
  { name: "TikTok", icon: Music2, className: "creator-tiktok" },
  { name: "YouTube", icon: Youtube, className: "creator-youtube" },
];

const requirements = [
  "Ter 5 mil seguidores ou mais.",
  "Ter 10 mil visualizações ou mais.",
  "Manter engajamento alto.",
  "Seguir o TheSlap no Instagram.",
  "Fazer parte do servidor do Discord.",
  "Creditar o desenvolvedor (Unknown) nos conteúdos.",
];

const benefits = [
  { label: "Selo verificado", icon: BadgeCheck },
  { label: "Suporte extra", icon: Headset },
  { label: "Atendimento mais rápido", icon: Clock3 },
  { label: "Divulgação", icon: Megaphone },
];

export default function CreatorsPage() {
  const me = trpc.auth.me.useQuery();
  if (me.isLoading) return <div className="profile-loading"><LoaderCircle className="spin" /> Verificando sua sessão…</div>;
  if (!me.data) return <div className="site-shell">
    <header className="masthead"><div className="masthead-inner"><Link href="/" className="brand"><span className="brand-spark"><Sparkles size={24} /></span><span>TheSlap<span className="brand-dot">.</span><small>2.0</small></span></Link><Link href="/" className="account-links back-short"><ArrowLeft size={15} /> Mural</Link></div></header>
    <main className="creator-screen"><section className="empty-feed"><div className="empty-icon"><Users size={26} /></div><h1>Área para membros</h1><p>Entre na sua conta para ver o Programa de Criadores TheSlap.</p><Link href="/login" className="button-pop">Entrar</Link></section></main>
  </div>;
  return <div className="site-shell">
    <div className="creator-sticky-header">
      <header className="masthead"><div className="masthead-inner"><Link href="/" className="brand"><span className="brand-spark"><Sparkles size={24} /></span><span>TheSlap<span className="brand-dot">.</span><small>2.0</small></span></Link><Link href="/" className="account-links back-short"><ArrowLeft size={15} /> Mural</Link></div></header>
      <nav className="main-nav" aria-label="Navegação principal"><div className="nav-inner"><Link href="/">Mural</Link><Link href="/creators" className="nav-home">Programa de criadores</Link><NotificationNavLink /></div></nav>
    </div>
    <main className="creator-screen">
      <section className="creator-hero">
        <span className="creator-kicker"><Sparkles size={14} /> SUA VOZ. SEU MOMENTO.</span>
        <h1>Programa de Criadores <span>TheSlap</span></h1>
        <p>Crie conteúdo sobre o TheSlap.com 2.0, compartilhe com sua comunidade e ajude a espalhar a energia do mural.</p>
        <div className="creator-platforms" aria-label="Plataformas participantes">{platforms.map(({ name, icon: Icon, className }) => <span className={`creator-platform ${className}`} key={name}><Icon size={17} /> {name}</span>)}</div>
      </section>
      <section className="creator-metrics" aria-label="Requisitos mínimos">
        <article className="creator-metric"><Users size={21} /><strong>5K+</strong><span>seguidores</span></article>
        <article className="creator-metric"><Eye size={21} /><strong>10K+</strong><span>visualizações</span></article>
      </section>
      <section className="creator-requirements">
        <div className="creator-section-heading"><span className="creator-section-icon"><BadgeCheck size={19} /></span><div><span className="eyebrow">ANTES DE PARTICIPAR</span><h2>Requisitos do programa</h2></div></div>
        <ul>{requirements.map((requirement, index) => <li key={requirement}><span className="creator-check">{String(index + 1).padStart(2, "0")}</span><span>{requirement}</span></li>)}</ul>
        <p className="creator-credit-note"><strong>Crédito obrigatório:</strong> mencione o desenvolvedor como <strong>Unknown</strong> no conteúdo publicado.</p>
      </section>
      <section className="creator-benefits">
        <div className="creator-section-heading"><span className="creator-section-icon creator-benefit-icon"><Sparkles size={19} /></span><div><span className="eyebrow">VANTAGENS</span><h2>Benefícios para criadores</h2></div></div>
        <ul className="creator-benefit-list">{benefits.map(({ label, icon: Icon }) => <li key={label}><Icon size={19} /><strong>{label}</strong></li>)}</ul>
      </section>
      <Link href="/" className="creator-back"><ArrowLeft size={15} /> Voltar ao mural</Link>
    </main>
    <footer className="site-footer"><span>TheSlap<span className="brand-dot">.</span> 2.0</span><span>Programa de Criadores</span><Link href="/">Voltar ao mural</Link></footer>
  </div>;
}
