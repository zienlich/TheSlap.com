import { trpc } from "@/lib/trpc";
import { ArrowLeft, Sparkles, LoaderCircle, Mail, LockKeyhole, AtSign, UserRound, KeyRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";

export default function AuthPage({ mode }: { mode: "login" | "signup" | "forgot" }) {
  const me = trpc.auth.me.useQuery(undefined, { enabled: mode === "forgot" });
  const [email, setEmail] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("email") ?? "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [code, setCode] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("code") ?? "");
  const [resetLinkToken, setResetLinkToken] = useState(() => Boolean(new URLSearchParams(window.location.hash.slice(1)).get("code") && new URLSearchParams(window.location.hash.slice(1)).get("email")));
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [resetStep, setResetStep] = useState<"email" | "code" | "done">(() => resetLinkToken ? "code" : "email");
  useEffect(() => {
    if (resetLinkToken) window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
  }, [resetLinkToken]);
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const done = async () => { await utils.auth.me.invalidate(); navigate("/"); };
  const login = trpc.auth.login.useMutation({ onSuccess: done });
  const signup = trpc.auth.signup.useMutation({ onSuccess: done });
  const createMyRecoveryLink = trpc.auth.createMyRecoveryLink.useMutation({ onSuccess: result => { setEmail(result.targetEmail); setCode(result.token); setResetLinkToken(true); setResetStep("code"); setPassword(""); setConfirmPassword(""); setMessage(""); }, onError: error => setMessage(error.message) });
  const completeReset = trpc.auth.completePasswordReset.useMutation({
    onSuccess: () => { setCode(""); setResetLinkToken(false); setResetStep("done"); setMessage("Senha redefinida. Agora você já pode entrar com a nova senha."); },
  });
  const busy = login.isPending || signup.isPending || completeReset.isPending;
  const error = login.error?.message ?? signup.error?.message ?? completeReset.error?.message;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setMessage("");
    if (mode === "login") login.mutate({ email, password });
    else if (mode === "signup") signup.mutate({ email, password, username, name });
    else if (resetStep === "code") {
      if (password !== confirmPassword) { setMessage("A confirmação da nova senha não corresponde."); return; }
      completeReset.mutate({ email, code, newPassword: password });
    }
  };

  const title = mode === "login" ? "Que bom te ver de volta" : mode === "signup" ? "Seu lugar no mural" : "Recuperar acesso";
  const showResetRequest = mode === "forgot" && resetStep === "email";
  const showResetCompletion = mode === "forgot" && resetStep === "code";
  return <main className="auth-screen"><Link href="/" className="auth-back"><ArrowLeft size={17} /> Voltar ao mural</Link><section className="auth-card"><div className="auth-brand"><span className="brand-spark"><Sparkles size={23} /></span><span>TheSlap<span className="brand-dot">.</span><small>2.0</small></span></div><div className="auth-kicker">{mode === "signup" ? "ABRA SEU ESPAÇO" : mode === "forgot" ? "RECUPERAÇÃO SEGURA" : "ENTRE NO SEU MUNDO"}</div><h1>{title}</h1><p className="auth-intro">{mode === "signup" ? "Crie seu perfil e comece a compartilhar suas novidades." : mode === "forgot" ? "Gere um link temporário para redefinir a senha da conta conectada." : "Entre com seu e-mail e senha para voltar à conversa."}</p>
    {mode === "forgot" && resetStep === "email" && <div className="form-alert recovery-notice" role="status">O link expira em 15 minutos e só pode ser usado uma vez. Ele só pode ser gerado para a própria conta conectada.</div>}
    {mode === "forgot" && resetStep === "done" && <div className="form-success" role="status">{message}<p><Link href="/login">Ir para o login</Link></p></div>}
    {mode !== "forgot" && <form onSubmit={submit} className="auth-form">
      {mode === "signup" && <><label>Seu nome<div className="input-wrap"><UserRound size={17} /><input autoComplete="name" value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={60} required placeholder="Como querem te chamar?" /></div></label><label>Nome de usuário<div className="input-wrap"><AtSign size={17} /><input autoComplete="username" value={username} onChange={e => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))} minLength={3} maxLength={30} pattern="[a-z0-9_]{3,30}" required placeholder="seuusuario" /></div><small>Use letras minúsculas, números e _ (3 a 30 caracteres).</small></label></>}
      <label>E-mail<div className="input-wrap"><Mail size={17} /><input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required maxLength={320} placeholder="voce@exemplo.com" /></div></label>
      <label>Senha<div className="input-wrap"><LockKeyhole size={17} /><input type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={e => setPassword(e.target.value)} minLength={mode === "signup" ? 10 : 1} maxLength={128} required placeholder={mode === "signup" ? "Pelo menos 10 caracteres" : "Sua senha"} /></div>{mode === "signup" && <small>Use pelo menos 10 caracteres.</small>}</label>
      {error && <div className="form-alert" role="alert">{error}</div>}{message && <div className="form-success" role="status">{message}</div>}
      <button className="button-pop auth-submit" disabled={busy}>{busy ? <LoaderCircle size={18} className="spin" /> : null}{mode === "login" ? "Entrar no mural" : "Criar meu perfil"}</button>
    </form>}
    {showResetRequest && <section className="admin-table-card self-recovery-card"><h3>Redefinição de senha</h3>{me.isLoading ? <p>Verificando a conta conectada…</p> : me.data?.email ? <><p>Conta conectada: <strong>{me.data.email}</strong>. A redefinição vale somente para esta conta e o link expira em 15 minutos, com uso único.</p><button type="button" className="button-pop" disabled={createMyRecoveryLink.isPending} onClick={() => { setMessage(""); createMyRecoveryLink.mutate(); }}>{createMyRecoveryLink.isPending ? "Gerando…" : "Redefinir Senha"}</button>{message && <p className="form-alert" role="alert">{message}</p>}</> : <p>Para redefinir a senha, entre na conta que deseja recuperar. Não é possível escolher o e-mail de outra conta.</p>}</section>}
    {showResetCompletion && <><form onSubmit={submit} className="auth-form">{!resetLinkToken && <label>Código de 8 dígitos<div className="input-wrap"><KeyRound size={17} /><input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 128))} pattern="[A-Za-z0-9_-]{8,128}" minLength={8} maxLength={128} required placeholder="00000000" /></div></label>}<label>Nova senha<div className="input-wrap"><LockKeyhole size={17} /><input type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} minLength={10} maxLength={128} required placeholder="Pelo menos 10 caracteres" /></div></label><label>Confirmar nova senha<div className="input-wrap"><LockKeyhole size={17} /><input type="password" autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} minLength={10} maxLength={128} required placeholder="Digite a nova senha novamente" /></div></label>{error && <div className="form-alert" role="alert">{error}</div>}{message && <div className="form-alert" role="alert">{message}</div>}<button className="button-pop auth-submit" disabled={busy}>{busy ? <LoaderCircle size={18} className="spin" /> : null} Redefinir senha</button></form></>}
    {mode === "login" && <Link href="/forgot-password" className="forgot-link">Esqueci minha senha</Link>}
    {mode === "forgot" && resetStep === "done" ? <div className="auth-switch">Voltar ao <Link href="/login">login</Link></div> : <div className="auth-switch">{mode === "login" ? <>Ainda não tem conta? <Link href="/signup">Crie seu perfil</Link></> : mode === "signup" ? <>Já tem conta? <Link href="/login">Entre aqui</Link></> : <>Lembrou a senha? <Link href="/login">Voltar ao login</Link></>}</div>}
    <p className="auth-footnote">Ao continuar, você ajuda a manter o mural leve e respeitoso. <Link href="/terms">Termos</Link> · <Link href="/privacy">Privacidade</Link> · <Link href="/support">Suporte</Link></p>
  </section></main>;
}
