import { useState } from "react";
import { ArrowLeft, KeyRound, Settings } from "lucide-react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { PASSWORD_RECOVERY_OPERATOR_EMAIL } from "@shared/const";
import NotFound from "@/pages/NotFound";

export default function RecoveryOperatorPage() {
  const me = trpc.auth.me.useQuery();
  const [email, setEmail] = useState("");
  const [issued, setIssued] = useState<{ token: string; targetEmail: string; expiresAt: Date } | null>(null);
  const [copied, setCopied] = useState(false);
  const createLink = trpc.auth.createRecoveryLink.useMutation({ onSuccess: result => { setIssued(result); setCopied(false); }, onError: () => { setIssued(null); setCopied(false); } });

  if (me.isLoading) return <div className="profile-loading">Carregando…</div>;
  if (!me.data) return <main className="auth-screen"><section className="auth-card"><h1>Entre para continuar</h1><Link href="/login">Ir para o login</Link></section></main>;
  if (me.data.email?.trim().toLowerCase() !== PASSWORD_RECOVERY_OPERATOR_EMAIL) return <NotFound />;

  const resetLink = issued ? `${window.location.origin}/forgot-password#${new URLSearchParams({ email: issued.targetEmail, code: issued.token }).toString()}` : "";
  const copyLink = async () => {
    if (!resetLink) return;
    try {
      await navigator.clipboard.writeText(resetLink);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return <div className="site-shell">
    <header className="masthead"><div className="masthead-inner"><Link href="/settings" className="brand"><span className="brand-spark"><Settings size={21} /></span><span>TheSlap<span className="brand-dot">.</span><small>RECUPERAÇÃO</small></span></Link><Link href="/settings" className="account-links"><ArrowLeft size={15} /> Configurações</Link></div></header>
    <main className="settings-page">
      <div className="settings-page-heading"><span className="settings-icon"><KeyRound size={22} /></span><div><p>FERRAMENTA RESTRITA</p><h1>Gerar link de redefinição</h1></div></div>
      <section className="settings-card">
        <p>Gere um link para uma pessoa que comprovou acesso ao e-mail cadastrado. O link permite que ela escolha uma senha nova; ele não revela a senha atual, expira em 15 minutos e só pode ser usado uma vez. Gerar outro link invalida o anterior.</p>
        <p className="form-alert" role="note">Envie o link ao titular por um canal confiável. Ele será mostrado somente nesta tela e não será enviado por e-mail. Nunca peça nem compartilhe a senha antiga.</p>
        <form className="auth-form settings-form" onSubmit={event => { event.preventDefault(); setIssued(null); setCopied(false); createLink.mutate({ email }); }}>
          <label>E-mail da conta a recuperar<input type="email" autoComplete="off" required maxLength={320} value={email} onChange={event => setEmail(event.target.value)} placeholder="pessoa@exemplo.com" /></label>
          {createLink.error && <p className="form-alert" role="alert">{createLink.error.message}</p>}
          <button className="button-pop" disabled={createLink.isPending}>{createLink.isPending ? "Gerando…" : "Gerar link temporário"}</button>
        </form>
        {issued && <div className="form-success" role="status"><strong>Link para {issued.targetEmail}</strong><label className="recovery-link-field">Link de redefinição<input readOnly value={resetLink} onFocus={event => event.currentTarget.select()} /></label><button type="button" className="button-pop" onClick={() => void copyLink()}>{copied ? "Link copiado" : "Copiar link"}</button><p>Válido por 15 minutos e uso único. Depois de entregar o link, oriente a pessoa a escolher uma nova senha.</p></div>}
      </section>
    </main>
  </div>;
}
