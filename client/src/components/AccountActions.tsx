import { useState } from "react";
import { useLocation } from "wouter";
import { AlertTriangle, UserRoundX, Trash2 } from "lucide-react";
import { trpc } from "@/lib/trpc";

export default function AccountActions() {
  const [deactivatePassword, setDeactivatePassword] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deactivateError, setDeactivateError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  const deactivate = trpc.auth.deactivateAccount.useMutation({
    onSuccess: async () => {
      setDeactivatePassword("");
      await utils.auth.me.invalidate();
      navigate("/login");
    },
    onError: error => setDeactivateError(error.message),
  });
  const deleteAccount = trpc.auth.deleteAccount.useMutation({
    onSuccess: async () => {
      setDeletePassword("");
      await utils.auth.me.invalidate();
      navigate("/login");
    },
    onError: error => setDeleteError(error.message),
  });

  return <section className="account-actions" aria-labelledby="account-actions-title">
    <h3 id="account-actions-title">Desativar ou excluir a conta</h3>
    <article className="account-action-panel">
      <div className="account-action-heading"><UserRoundX size={18} /><h4>Desativar conta</h4></div>
      <p>Seu acesso será encerrado e o perfil, as publicações e os comentários ficarão ocultos. Você poderá reativar a conta entrando novamente com sua senha. Conversas já entregues a outras pessoas podem continuar visíveis para elas.</p>
      <form className="auth-form" onSubmit={event => {
        event.preventDefault();
        setDeactivateError("");
        if (window.confirm("Desativar sua conta agora? O acesso será encerrado. Você poderá reativá-la entrando novamente.")) {
          deactivate.mutate({ password: deactivatePassword });
        }
      }}>
        <label>Confirme com sua senha atual<input type="password" autoComplete="current-password" value={deactivatePassword} onChange={event => setDeactivatePassword(event.target.value)} required minLength={1} maxLength={128} /></label>
        {deactivateError && <p className="form-alert" role="alert">{deactivateError}</p>}
        <button className="danger-action" type="submit" disabled={deactivate.isPending}>{deactivate.isPending ? "Desativando…" : "Desativar conta"}</button>
      </form>
    </article>

    <article className="account-action-panel account-action-panel--danger">
      <div className="account-action-heading"><AlertTriangle size={18} /><h4>Excluir conta permanentemente</h4></div>
      <p>Esta ação não pode ser desfeita. A conta e os dados associados no site — incluindo publicações, comentários, relações de seguir, notificações, inscrições de criadores e mensagens — serão removidos.</p>
      <p className="account-action-storage-note">Observação: a exclusão remove as referências às mídias do banco de dados, mas arquivos enviados anteriormente podem permanecer no armazenamento ou em cache e exigir uma solicitação adicional ao suporte para remoção física.</p>
      <form className="auth-form" onSubmit={event => {
        event.preventDefault();
        setDeleteError("");
        if (window.confirm("EXCLUIR PERMANENTEMENTE? A conta, publicações, comentários, relações e mensagens associadas serão apagadas e não poderão ser recuperadas.")) {
          deleteAccount.mutate({ password: deletePassword });
        }
      }}>
        <label>Confirme com sua senha atual<input type="password" autoComplete="current-password" value={deletePassword} onChange={event => setDeletePassword(event.target.value)} required minLength={1} maxLength={128} /></label>
        {deleteError && <p className="form-alert" role="alert">{deleteError}</p>}
        <button className="danger-action" type="submit" disabled={deleteAccount.isPending}><Trash2 size={15} />{deleteAccount.isPending ? "Excluindo…" : "Excluir minha conta"}</button>
      </form>
    </article>
  </section>;
}
