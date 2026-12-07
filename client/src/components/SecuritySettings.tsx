import { trpc } from "@/lib/trpc";
import { useState } from "react";
import { KeyRound, MonitorSmartphone, LogOut } from "lucide-react";

export default function SecuritySettings({ showPassword = true, showSessions = true }: { showPassword?: boolean; showSessions?: boolean }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [notice, setNotice] = useState("");
  const utils = trpc.useUtils();
  const sessions = trpc.auth.mySessions.useQuery(undefined, { enabled: showSessions });
  const change = trpc.auth.changePassword.useMutation({ onSuccess: () => { setCurrentPassword(""); setNewPassword(""); setConfirmation(""); setNotice("Senha alterada. As sessões existentes permanecem ativas."); } });
  const revoke = trpc.auth.revokeOtherSessions.useMutation({ onSuccess: async result => { setNotice(`${result.revoked} sessão(ões) encerrada(s) em outros dispositivos.`); await utils.auth.mySessions.invalidate(); } });
  return <section className="profile-edit-card">
    {showPassword && <><div className="edit-title"><strong><KeyRound size={16} /> Alterar senha</strong></div>
    <form className="auth-form" onSubmit={event => { event.preventDefault(); setNotice(""); if (newPassword !== confirmation) { setNotice("A confirmação não corresponde à nova senha."); return; } change.mutate({ currentPassword, newPassword }); }}>
      <label>Senha atual<input type="password" autoComplete="current-password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} required maxLength={128} /></label>
      <label>Nova senha<input type="password" autoComplete="new-password" value={newPassword} onChange={event => setNewPassword(event.target.value)} required minLength={10} maxLength={128} /></label>
      <label>Confirmar nova senha<input type="password" autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} required minLength={10} maxLength={128} /></label>
      {change.error && <p className="form-alert" role="alert">{change.error.message}</p>}{notice && <p className="form-success" role="status">{notice}</p>}
      <button className="button-pop" disabled={change.isPending}>{change.isPending ? "Alterando…" : "Concluir alteração"}</button>
    </form><div className="admin-table-card"><h3>Esqueci minha senha</h3><p>A recuperação automática envia um código de uso único válido por 15 minutos para o e-mail cadastrado. Nunca compartilhe o código. Se o envio não estiver configurado ou falhar, fale com o suporte.</p><a className="button-pop recovery-link-button" href="/forgot-password"><KeyRound size={15} /> Redefinição de senha</a></div></>}
    {showSessions && <><div className="edit-title"><strong><MonitorSmartphone size={16} /> Dispositivos conectados</strong></div>
    <p>Por segurança, esta lista mostra horários de sessão, não dados detalhados do dispositivo.</p>
    {sessions.isLoading ? <p>Carregando sessões…</p> : sessions.error ? <p className="form-alert">Não foi possível carregar suas sessões.</p> : <ul>{sessions.data?.map(session => <li key={session.id}>{session.current ? "Este dispositivo (sessão atual)" : "Outro dispositivo"} — início {new Date(session.createdAt).toLocaleString("pt-BR")} · expira {new Date(session.expiresAt).toLocaleDateString("pt-BR")}</li>)}</ul>}
    <button type="button" className="danger-action" disabled={revoke.isPending || sessions.data?.every(session => session.current)} onClick={() => { if (window.confirm("Desconectar todos os outros dispositivos? A sessão deste dispositivo será mantida.")) revoke.mutate(); }}><LogOut size={15} /> {revoke.isPending ? "Encerrando…" : "Remover acesso dos outros dispositivos"}</button></>}
  </section>;
}
