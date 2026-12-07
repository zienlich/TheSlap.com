import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, LoaderCircle, ExternalLink, ClipboardList, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";

export default function CreatorApplicationsAdmin({ onBack }: { onBack: () => void }) {
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const applications = trpc.admin.creatorApplications.useQuery(undefined, { refetchOnMount: "always", refetchOnWindowFocus: true, refetchInterval: 10_000 });
  const utils = trpc.useUtils();
  const review = trpc.admin.reviewCreatorApplication.useMutation({ onSuccess: async () => { await utils.admin.creatorApplications.invalidate(); } });
  const deleteSelected = trpc.admin.deleteCreatorApplications.useMutation({
    onSuccess: async result => {
      setSelectedIds([]);
      toast.success(`${result.deletedCount} formulário(s) excluído(s).`);
      await utils.admin.creatorApplications.invalidate();
    },
    onError: error => toast.error(error.message),
  });
  const deleteAll = trpc.admin.deleteAllCreatorApplications.useMutation({
    onSuccess: async result => {
      setSelectedIds([]);
      toast.success(`${result.deletedCount} formulário(s) excluído(s).`);
      await utils.admin.creatorApplications.invalidate();
    },
    onError: error => toast.error(error.message),
  });
  const visibleIds = applications.data?.map(item => item.id) ?? [];
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.includes(id));
  const toggleSelected = (id: number) => setSelectedIds(current => current.includes(id) ? current.filter(selected => selected !== id) : [...current, id]);
  const toggleAllVisible = () => setSelectedIds(current => allVisibleSelected ? current.filter(id => !visibleIds.includes(id)) : Array.from(new Set([...current, ...visibleIds])));

  return <main className="admin-screen">
    <button className="settings-back" onClick={onBack}><ArrowLeft size={17} /> Voltar ao painel</button>
    <div className="section-ribbon"><span>CRIADORES</span><strong>Revisar formulários</strong><button className="grant-admin-button" type="button" onClick={() => applications.refetch()} disabled={applications.isFetching}><RefreshCw size={15} /> Atualizar</button></div>
    <p>A regra de 18–60 anos vale somente para novas inscrições. A administração pode consultar e revisar todos os formulários, sem filtro por idade.</p>
    <div className="creator-applications-toolbar">
      <button className="grant-admin-button" type="button" onClick={toggleAllVisible} disabled={!visibleIds.length}>{allVisibleSelected ? "Desmarcar visíveis" : "Selecionar visíveis"}</button>
      <span>{selectedIds.length} selecionado(s)</span>
      <button className="danger-action" type="button" onClick={() => {
        if (selectedIds.length && window.confirm(`Excluir permanentemente os ${selectedIds.length} formulário(s) selecionado(s)? Esta ação não pode ser desfeita.`)) deleteSelected.mutate({ applicationIds: selectedIds });
      }} disabled={!selectedIds.length || deleteSelected.isPending || deleteAll.isPending}><Trash2 size={14} /> {deleteSelected.isPending ? "Excluindo…" : "Deletar selecionados"}</button>
      <button className="danger-action" type="button" onClick={() => {
        if (window.confirm("DELET ALL: excluir permanentemente todos os formulários de inscrição de criadores, inclusive os que não estão nesta página? Esta ação não pode ser desfeita.")) deleteAll.mutate();
      }} disabled={deleteSelected.isPending || deleteAll.isPending}><Trash2 size={14} /> {deleteAll.isPending ? "Excluindo tudo…" : "Delet all"}</button>
    </div>
    {applications.isLoading ? <div className="profile-loading"><LoaderCircle className="spin" /> Carregando inscrições…</div> : applications.error ? <div className="form-alert" role="alert"><p>Não foi possível carregar os formulários: {applications.error.message}</p><button className="grant-admin-button" type="button" onClick={() => applications.refetch()} disabled={applications.isFetching}>Tentar novamente</button></div> : applications.data?.length ? <div className="creator-application-list">{applications.data.map(item => <article className="admin-table-card creator-application-card" key={item.id}>
      <header><div><h2>{item.fullName}</h2><p>@{item.username} · conta {item.accountUsername ? `@${item.accountUsername}` : "não encontrada"}</p></div><label className="creator-application-select"><input type="checkbox" checked={selectedIds.includes(item.id)} onChange={() => toggleSelected(item.id)} aria-label={`Selecionar formulário de @${item.username}`} /> Selecionar</label><span className={`status-pill ${item.status === "approved" ? "active" : item.status === "rejected" ? "suspended" : "pending"}`}>{item.status === "pending" ? "Pendente" : item.status === "in_review" ? "Em análise" : item.status === "approved" ? "Aprovado" : "Recusado"}</span></header>
      <dl><dt>E-mail</dt><dd><a href={`mailto:${item.email}`}>{item.email}</a></dd><dt>Telefone</dt><dd>{item.phone}</dd><dt>Idade</dt><dd>{item.age ? `${item.age} anos` : "Não informada (inscrição anterior)"}</dd><dt>Instagram</dt><dd><a href={item.instagramUrl} target="_blank" rel="noreferrer">{item.instagramUrl} <ExternalLink size={13} /></a></dd><dt>YouTube</dt><dd><a href={item.youtubeUrl} target="_blank" rel="noreferrer">{item.youtubeUrl} <ExternalLink size={13} /></a></dd><dt>TikTok</dt><dd><a href={item.tiktokUrl} target="_blank" rel="noreferrer">{item.tiktokUrl} <ExternalLink size={13} /></a></dd><dt>Descrição do conteúdo</dt><dd className="creator-description">{item.contentDescription}</dd><dt>Enviado</dt><dd>{new Date(item.submittedAt).toLocaleString("pt-BR")}</dd></dl>
      <label className="creator-review-note">Nota administrativa<textarea value={notes[item.id] ?? item.adminNote ?? ""} maxLength={1000} rows={2} placeholder="Observação interna (opcional)" onChange={event => setNotes(current => ({ ...current, [item.id]: event.target.value }))} /></label>
      <div className="creator-review-actions"><button disabled={review.isPending} onClick={() => review.mutate({ applicationId: item.id, status: "in_review", adminNote: notes[item.id] ?? item.adminNote ?? null })}>Em análise</button><button disabled={review.isPending} onClick={() => review.mutate({ applicationId: item.id, status: "approved", adminNote: notes[item.id] ?? item.adminNote ?? null })}>Aprovar</button><button className="danger-action" disabled={review.isPending} onClick={() => review.mutate({ applicationId: item.id, status: "rejected", adminNote: notes[item.id] ?? item.adminNote ?? null })}>Recusar</button></div>
    </article>)}</div> : <section className="empty-feed"><ClipboardList size={28} /><h2>Nenhum formulário enviado</h2><p>Quando alguém se inscrever no Programa de Criadores, o formulário aparecerá aqui.</p></section>}
  </main>;
}
