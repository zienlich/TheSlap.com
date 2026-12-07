import { trpc } from "@/lib/trpc";
import { ArrowLeft, LoaderCircle, Shield, Users, MessageCircle, FileText, Ban, BadgeCheck, UserPlus, Bot, Trash2, KeyRound } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { MAX_FOLLOWER_COUNT, parseFollowerCountInput } from "@/lib/follower-count";
import { BotBadge } from "@/components/BotBadge";
import CreatorApplicationsAdmin from "@/components/CreatorApplicationsAdmin";
import { PASSWORD_RECOVERY_OPERATOR_EMAIL } from "@shared/const";

const formatCount = (value: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(value);

export default function AdminPage() {
  const me = trpc.auth.me.useQuery();
  const stats = trpc.admin.stats.useQuery();
  const [showCreatorApplications, setShowCreatorApplications] = useState(false);
  const people = trpc.admin.users.useQuery();
  const bots = trpc.admin.demoBots.useQuery();
  const moderation = trpc.admin.moderation.useQuery();
  const utils = trpc.useUtils();
  const [countDrafts, setCountDrafts] = useState<Record<number, string>>({});
  const [followingDrafts, setFollowingDrafts] = useState<Record<number, string>>({});
  const [likeDrafts, setLikeDrafts] = useState<Record<number, string>>({});
  const [adminSearch, setAdminSearch] = useState("");
  const [selectedAdminUser, setSelectedAdminUser] = useState<number | null>(null);
  const [botSeedMessage, setBotSeedMessage] = useState("");
  const normalizedAdminSearch = adminSearch.trim();
  const adminCandidates = trpc.admin.searchUsers.useQuery(
    { search: normalizedAdminSearch.length >= 2 ? normalizedAdminSearch : "xx" },
    { enabled: normalizedAdminSearch.length >= 2 },
  );
  const refreshPeople = async () => Promise.all([utils.admin.users.invalidate(), utils.admin.demoBots.invalidate(), utils.admin.stats.invalidate(), utils.users.profile.invalidate(), utils.feed.list.invalidate()]);
  const toggle = trpc.admin.setSuspended.useMutation({ onSuccess: async () => { await refreshPeople(); } });
  const setVerified = trpc.admin.setVerified.useMutation({ onSuccess: async () => { await refreshPeople(); } });
  const setTestCount = trpc.admin.setFollowerCountTestValue.useMutation({ onSuccess: async (_data, variables) => { setCountDrafts(current => { const next = { ...current }; delete next[variables.userId]; return next; }); await Promise.all([utils.admin.users.invalidate(), utils.users.profile.invalidate()]); }, onError: error => toast.error(error.message) });
  const setTestFollowing = trpc.admin.setFollowingCountTestValue.useMutation({ onSuccess: async (_data, variables) => { setFollowingDrafts(current => { const next = { ...current }; delete next[variables.userId]; return next; }); await Promise.all([utils.admin.users.refetch(), utils.users.profile.invalidate()]); }, onError: error => toast.error(error.message) });
  const setTestLikes = trpc.admin.setLikeCountTestValue.useMutation({ onSuccess: async (_data, variables) => { setLikeDrafts(current => { const next = { ...current }; delete next[variables.postId]; return next; }); await Promise.all([utils.admin.moderation.invalidate(), utils.feed.list.invalidate()]); }, onError: error => toast.error(error.message) });
  const removeAdmin = trpc.admin.removeAdmin.useMutation({ onSuccess: async () => { await Promise.all([utils.admin.users.invalidate(), utils.admin.stats.invalidate()]); }, onError: error => toast.error(error.message) });
  const grantAdmin = trpc.admin.grantAdmin.useMutation({
    onSuccess: async () => {
      setAdminSearch("");
      setSelectedAdminUser(null);
      await Promise.all([utils.admin.users.invalidate(), utils.admin.stats.invalidate()]);
    },
    onError: error => toast.error(error.message),
  });
  const seedBots = trpc.admin.seedDemoBots.useMutation({
    onSuccess: async result => {
      setBotSeedMessage(`Novos bots: ${result.accountsCreated}; já existentes: ${result.accountsExisting}; posts: ${result.postsCreated}; comentários: ${result.commentsCreated}.${result.occupiedUsernames.length ? ` Nomes de usuário ocupados e ignorados: ${result.occupiedUsernames.join(", ")}.` : ""}`);
      await Promise.all([refreshPeople(), utils.admin.moderation.invalidate(), utils.users.suggestions.invalidate()]);
    },
    onError: error => toast.error(error.message),
  });
  const deleteUserAccount = trpc.admin.deleteUserAccount.useMutation({
    onSuccess: async result => {
      toast.success(`A conta @${result.username} foi excluída; ${result.postsRemoved} publicação(ões) removida(s).`);
      await Promise.all([refreshPeople(), utils.admin.moderation.invalidate(), utils.notifications.list.invalidate(), utils.users.following.invalidate(), utils.users.suggestions.invalidate()]);
    },
    onError: error => toast.error(error.message),
  });
  const deleteBot = trpc.admin.deleteDemoBot.useMutation({
    onSuccess: async result => {
      toast.success(`Conta @${result.username} excluída; ${result.postsRemoved} publicações removidas.`);
      await Promise.all([refreshPeople(), utils.admin.moderation.invalidate(), utils.users.suggestions.invalidate(), utils.notifications.list.invalidate()]);
    },
    onError: error => toast.error(error.message),
  });
  const removePost = trpc.admin.removePost.useMutation({ onSuccess: async () => { await Promise.all([utils.admin.moderation.invalidate(), utils.admin.stats.invalidate(), utils.feed.list.invalidate()]); } });
  const moderateComment = trpc.admin.moderateComment.useMutation({ onSuccess: async () => { await Promise.all([utils.admin.moderation.invalidate(), utils.admin.stats.invalidate()]); } });
  const chosenAccount = adminCandidates.data?.find(account => account.id === selectedAdminUser);

  if (stats.isLoading) return <div className="profile-loading"><LoaderCircle className="spin" /> Carregando painel…</div>;
  if (stats.error) return <main className="profile-screen"><Link href="/" className="auth-back"><ArrowLeft size={17} /> Voltar ao mural</Link><section className="empty-feed"><Shield size={30} /><h1>Acesso restrito</h1><p>Este painel exige uma conta com papel administrativo.</p></section></main>;
  if (showCreatorApplications) return <div className="site-shell"><header className="masthead"><div className="masthead-inner"><Link href="/admin" className="brand"><span className="brand-spark"><Shield size={21}/></span><span>TheSlap<span className="brand-dot">.</span><small>ADMIN</small></span></Link></div></header><CreatorApplicationsAdmin onBack={()=>setShowCreatorApplications(false)}/></div>;

  return <div className="site-shell">
    <header className="masthead"><div className="masthead-inner"><Link href="/" className="brand"><span className="brand-spark"><Shield size={21} /></span><span>TheSlap<span className="brand-dot">.</span><small>ADMIN</small></span></Link><Link href="/" className="account-links back-short"><ArrowLeft size={15} /> Mural</Link></div></header>
    <main className="admin-screen">
      <div className="section-ribbon"><span>CONTROLE</span><strong>Painel administrativo</strong><button className="grant-admin-button" type="button" aria-label="Abrir formulários de criadores" title="Abrir formulários de criadores" onClick={()=>setShowCreatorApplications(true)}>+📊</button></div>
      <div className="admin-stats">{[{ label: "Contas", value: stats.data?.users ?? 0, icon: Users }, { label: "Publicações", value: stats.data?.posts ?? 0, icon: FileText }, { label: "Comentários", value: stats.data?.comments ?? 0, icon: MessageCircle }, { label: "Banidas", value: stats.data?.suspended ?? 0, icon: Ban }].map(card => <div className="stat-card" key={card.label}><card.icon size={20} /><span>{card.label}</span><strong>{card.value}</strong></div>)}</div>

      {me.data?.email?.trim().toLowerCase() === PASSWORD_RECOVERY_OPERATOR_EMAIL && <section className="admin-table-card"><h2>Recuperação de senha</h2><p>Gere um link temporário e de uso único para a pessoa escolher uma nova senha. O link não revela a senha atual; confirme a identidade do solicitante antes de entregá-lo.</p><Link className="grant-admin-button" href="/support/password-recovery"><KeyRound size={15} /> Gerar link de redefinição</Link></section>}

      <section className="admin-table-card admin-promotion-card">
        <h2>Adicionar administrador</h2>
        <p>Pesquise uma conta existente pelo nome, usuário ou e-mail. A conta precisa estar ativa; confirme antes de conceder acesso ao painel e às ferramentas de moderação.</p>
        <label htmlFor="admin-account-search">Buscar conta</label>
        <input id="admin-account-search" type="search" autoComplete="off" value={adminSearch} placeholder="Nome, @usuário ou e-mail" onChange={event => { setAdminSearch(event.target.value); setSelectedAdminUser(null); }} />
        {normalizedAdminSearch.length < 2 ? <small>Digite pelo menos 2 caracteres para buscar.</small> : adminCandidates.isFetching ? <small>Buscando contas…</small> : adminCandidates.error ? <small role="alert">Não foi possível buscar contas.</small> : adminCandidates.data?.length ? <>
          <label htmlFor="admin-account-select">Escolher conta</label>
          <select id="admin-account-select" value={selectedAdminUser ?? ""} onChange={event => setSelectedAdminUser(event.target.value ? Number(event.target.value) : null)}>
            <option value="">Selecione uma conta…</option>
            {adminCandidates.data.map(account => <option key={account.id} value={account.id} disabled={account.isBot || account.role === "admin" || account.status !== "active"}>{account.name ?? account.username} — @{account.username} · {account.email ?? "sem e-mail"}{account.isBot ? " · BOT de demonstração" : account.role === "admin" ? " · já é admin" : account.status !== "active" ? " · conta suspensa" : ""}</option>)}
          </select>
          <button className="grant-admin-button" type="button" disabled={!chosenAccount || chosenAccount.isBot || chosenAccount.role === "admin" || chosenAccount.status !== "active" || grantAdmin.isPending} onClick={() => {
            if (!chosenAccount) return;
            const confirmed = window.confirm(`Conceder acesso administrativo a @${chosenAccount.username}? Essa conta poderá acessar o painel e as ferramentas de moderação.`);
            if (confirmed) grantAdmin.mutate({ userId: chosenAccount.id });
          }}><UserPlus size={15} /> {grantAdmin.isPending ? "Concedendo…" : "Adicionar como admin"}</button>
        </> : <small>Nenhuma conta encontrada.</small>}
      </section>

      <section className="admin-table-card admin-bot-card"><h2>Contas bot de demonstração</h2><p>Cria ou completa 10 perfis de demonstração com avatares ilustrados, 10 posts de amostra e até 10 comentários apenas entre bots; a identificação permanece restrita ao painel administrativo. Não cria curtidas, seguidores, mensagens privadas nem notificações.</p><button className="grant-admin-button" type="button" onClick={() => { setBotSeedMessage(""); seedBots.mutate(); }} disabled={seedBots.isPending}><Bot size={15} /> {seedBots.isPending ? "Preparando contas de demonstração…" : "Criar / completar 10 bots"}</button>{botSeedMessage && <p className="admin-bot-result" role="status">{botSeedMessage}</p>}</section>

      <section className="admin-table-card admin-bot-card"><h2>Excluir conta bot</h2><p>A exclusão remove a conta, suas publicações e as interações ligadas a elas. Comentários, curtidas e compartilhamentos de outras pessoas nas publicações desse bot também serão removidos. Vínculos de seguir, mensagens diretas e notificações associados à conta também serão apagados; nenhuma outra conta será excluída.</p>{bots.isLoading ? <LoaderCircle className="spin" /> : bots.data?.length ? <div className="follower-test-list">{bots.data.map(person => <div className="follower-test-row" key={person.id}><div><strong>{person.name ?? person.username}<BotBadge isBot /></strong><small>@{person.username} · {person.status === "active" ? "ativa" : person.status === "deactivated" ? "desativada" : "suspensa"}</small></div><button className="danger-action" type="button" disabled={deleteBot.isPending} onClick={() => { const confirmed = window.confirm(`Excluir permanentemente a conta BOT @${person.username}? Suas publicações, comentários, curtidas, compartilhamentos, vínculos de seguir, mensagens diretas e notificações relacionadas serão apagados. Comentários, curtidas e compartilhamentos feitos por outras pessoas nas publicações do bot também serão removidos. Essa ação não pode ser desfeita.`); if (confirmed) deleteBot.mutate({ userId: person.id }); }}><Trash2 size={14} /> Excluir bot</button></div>)}</div> : <p className="admin-empty-note">Não há contas bot para excluir.</p>}</section>

      <section className="admin-table-card"><h2>Contas</h2><p>Banir revoga sessões ativas; ao desbanir, a pessoa precisará entrar novamente. O selo pode ser concedido ou removido aqui. Excluir remove permanentemente os dados relacionais da conta; mídias já enviadas podem exigir remoção separada do armazenamento. A conta do desenvolvedor é protegida. A conta shadowcorporacao@gmail.com só pode ser excluída, verificada ou banida por zienlichpessoal@gmail.com.</p>{people.isLoading ? <LoaderCircle className="spin" /> : <div className="admin-table-wrap"><table><thead><tr><th>Pessoa</th><th>Usuário</th><th>E-mail</th><th>Verificação</th><th>Estado</th><th>Permissão</th><th>Ações</th></tr></thead><tbody>{people.data?.map(person => <tr key={person.id}><td data-label="Pessoa">{person.name}<BotBadge isBot={person.isBot} /></td><td data-label="Usuário">@{person.username}</td><td data-label="E-mail">{person.email}</td><td data-label="Verificação"><span className={`status-pill ${person.isVerified ? "active" : "suspended"}`}>{person.isVerified ? "verificada" : "comum"}</span></td><td data-label="Estado"><span className={`status-pill ${person.status}`}>{person.status === "active" ? "ativa" : person.status === "deactivated" ? "desativada" : "banida"}</span></td><td data-label="Permissão">{person.role === "admin" ? person.isProtectedDeveloper ? "Desenvolvedor protegido" : <button className="danger-action" disabled={removeAdmin.isPending} onClick={() => { if (window.confirm(`Remover o acesso administrativo de @${person.username}?`)) removeAdmin.mutate({ userId: person.id }); }}>Remover admin</button> : "Usuário"}</td><td data-label="Ações" className="admin-action-cell"><button onClick={() => setVerified.mutate({ userId: person.id, verified: !person.isVerified })} disabled={setVerified.isPending || (person.isProtectedSupportAccount && !person.canManageProtectedSupportAccount)} title={person.isProtectedSupportAccount && !person.canManageProtectedSupportAccount ? "Somente o desenvolvedor pode alterar esta conta" : undefined}><BadgeCheck size={13} /> {person.isVerified ? "Remover selo" : "Verificar"}</button><button className="danger-action" disabled={person.role === "admin" || toggle.isPending || (person.isProtectedSupportAccount && !person.canManageProtectedSupportAccount)} title={person.isProtectedSupportAccount && !person.canManageProtectedSupportAccount ? "Somente o desenvolvedor pode alterar esta conta" : undefined} onClick={() => toggle.mutate({ userId: person.id, suspended: person.status === "active" })}>{person.status === "active" ? "Banir" : person.status === "deactivated" ? "Reativar" : "Desbanir"}</button><button className="danger-action" disabled={person.isProtectedDeveloper || (person.isProtectedSupportAccount && !person.canManageProtectedSupportAccount) || person.id === undefined || deleteUserAccount.isPending} title={person.isProtectedDeveloper ? "A conta do desenvolvedor é protegida" : person.isProtectedSupportAccount && !person.canManageProtectedSupportAccount ? "Somente o desenvolvedor pode excluir esta conta" : "Excluir permanentemente esta conta"} onClick={() => { const confirmed = window.confirm(`Excluir permanentemente a conta @${person.username}? Isso remove o perfil, publicações, comentários, curtidas, compartilhamentos, seguidores/seguindo, mensagens, sessões e inscrições associadas. Mídias podem continuar no armazenamento/cache e exigir remoção pelo suporte. Esta ação não pode ser desfeita.`); if (confirmed) deleteUserAccount.mutate({ userId: person.id }); }}>{deleteUserAccount.isPending ? "Excluindo…" : "Excluir conta"}</button></td></tr>)}</tbody></table></div>}</section>

      <section className="admin-table-card follower-test-card"><h2>Contagem pública de seguidores</h2><p>Defina o número exibido nos perfis, sem criar contas nem relações de seguir. Aceita números com ponto como separador (12.345) e sufixos K/M: 12K = 12.000, 1,5M = 1.500.000.</p><div className="follower-test-list">{people.data?.map(person => { const draft = countDrafts[person.id]; const profileCount = person.followerCountTestValue ?? person.realFollowers; const preview = draft === undefined ? profileCount : parseFollowerCountInput(draft); return <div className="follower-test-row" key={person.id}><div><strong>@{person.username}</strong><small>Relações reais: {formatCount(person.realFollowers)} · Perfil público: {formatCount(profileCount)}</small><small className="follower-test-preview">Prévia do perfil: {preview === null ? "digite uma contagem válida" : `${formatCount(preview)} seguidores`}</small></div><div className="follower-test-controls"><input type="text" inputMode="text" maxLength={18} placeholder="ex.: 12K ou 1,5M" value={draft ?? formatCount(profileCount)} aria-label={`Contagem pública de seguidores para @${person.username}. Aceita K e M`} onChange={event => setCountDrafts(current => ({ ...current, [person.id]: event.target.value }))} /><button onClick={() => { const raw = countDrafts[person.id] ?? formatCount(profileCount); const value = parseFollowerCountInput(raw); if (value !== null) setTestCount.mutate({ userId: person.id, followerCountTestValue: value }); else toast.error(`Informe uma contagem entre 0 e ${formatCount(MAX_FOLLOWER_COUNT)}. Exemplos: 12K ou 1,5M.`); }} disabled={setTestCount.isPending}>Definir</button><button type="button" onClick={() => setTestCount.mutate({ userId: person.id, followerCountTestValue: null })} disabled={setTestCount.isPending || person.followerCountTestValue === null}>Limpar</button></div></div>; })}</div></section>

      <section className="admin-table-card follower-test-card"><h2>Contagem pública de seguindo</h2><p>Defina o número exibido como “seguindo” no perfil, sem criar relações reais. Aceita números e sufixos K/M; limpe para voltar ao total real.</p><div className="follower-test-list">{people.data?.map(person => { const draft = followingDrafts[person.id]; const profileCount = person.followingCountTestValue ?? person.realFollowing; const preview = draft === undefined ? profileCount : parseFollowerCountInput(draft); return <div className="follower-test-row" key={person.id}><div><strong>@{person.username}</strong><small>Relações reais: {formatCount(person.realFollowing)} · Perfil público: {formatCount(profileCount)}</small><small className="follower-test-preview">Prévia do perfil: {preview === null ? "digite uma contagem válida" : `${formatCount(preview)} seguindo`}</small></div><div className="follower-test-controls"><input type="text" inputMode="text" maxLength={18} placeholder="ex.: 12K ou 1,5M" value={draft ?? formatCount(profileCount)} aria-label={`Contagem pública de seguindo para @${person.username}. Aceita K e M`} onChange={event => setFollowingDrafts(current => ({ ...current, [person.id]: event.target.value }))} /><button onClick={() => { const value = parseFollowerCountInput(followingDrafts[person.id] ?? formatCount(profileCount)); if (value !== null) setTestFollowing.mutate({ userId: person.id, followingCountTestValue: value }); else toast.error(`Informe uma contagem entre 0 e ${formatCount(MAX_FOLLOWER_COUNT)}. Exemplos: 12K ou 1,5M.`); }} disabled={setTestFollowing.isPending}>Definir</button><button type="button" onClick={() => setTestFollowing.mutate({ userId: person.id, followingCountTestValue: null })} disabled={setTestFollowing.isPending || person.followingCountTestValue === null}>Limpar</button></div></div>; })}</div></section>

      <section className="admin-table-card like-test-card"><h2>Simular curtidas por publicação</h2><p>Define apenas a contagem exibida no mural. Não cria curtidas nem notificações; aceita números (12.345) e K/M (12K, 1,5M). Limpe para voltar ao total real.</p>{moderation.isLoading ? <LoaderCircle className="spin" /> : moderation.data?.posts.length ? <div className="follower-test-list">{moderation.data.posts.map(post => { const draft = likeDrafts[post.id]; const displayedCount = post.likeCountTestValue ?? post.realLikes; const preview = draft === undefined ? displayedCount : parseFollowerCountInput(draft); return <div className="follower-test-row" key={post.id}><div><strong>@{post.username} · publicação #{post.id}</strong><small>{post.content || "[publicação com mídia]"}</small><small className="follower-test-preview">Curtidas reais: {formatCount(post.realLikes)} · exibidas: {formatCount(displayedCount)} · prévia: {preview === null ? "contagem inválida" : formatCount(preview)}</small></div><div className="follower-test-controls"><input type="text" inputMode="text" maxLength={18} placeholder="ex.: 12K ou 1,5M" value={draft ?? formatCount(displayedCount)} aria-label={`Contagem de curtidas exibida para publicação ${post.id}`} onChange={event => setLikeDrafts(current => ({ ...current, [post.id]: event.target.value }))} /><button onClick={() => { const raw = likeDrafts[post.id] ?? formatCount(displayedCount); const value = parseFollowerCountInput(raw); if (value !== null) setTestLikes.mutate({ postId: post.id, likeCountTestValue: value }); else toast.error(`Informe uma contagem entre 0 e ${formatCount(MAX_FOLLOWER_COUNT)}. Exemplos: 12K ou 1,5M.`); }} disabled={setTestLikes.isPending}>Definir</button><button type="button" onClick={() => setTestLikes.mutate({ postId: post.id, likeCountTestValue: null })} disabled={setTestLikes.isPending || post.likeCountTestValue === null}>Limpar</button></div></div>; })}</div> : <p className="admin-empty-note">Não há publicações disponíveis para ajustar.</p>}</section>

      <div className="moderation-layout"><section className="admin-table-card"><h2>Publicações recentes</h2><p>O admin pode remover qualquer publicação; usuários também podem remover as próprias no mural.</p>{moderation.isLoading ? <LoaderCircle className="spin" /> : moderation.data?.posts.map(post => <article className="moderation-item" key={post.id}><div><strong>{post.name ?? `@${post.username}`}<BotBadge isBot={post.isBot} /></strong><p>{post.content || "[mídia]"}</p></div><button onClick={() => removePost.mutate({ postId: post.id })} disabled={removePost.isPending}>Remover</button></article>)}</section>
      <section className="admin-table-card"><h2>Comentários recentes</h2><p>Ocultar preserva o registro; remover marca como removido.</p>{moderation.isLoading ? <LoaderCircle className="spin" /> : moderation.data?.comments.map(comment => <article className="moderation-item" key={comment.id}><div><strong>{comment.name ?? `@${comment.username}`}<BotBadge isBot={comment.isBot} /></strong><p>{comment.content}</p></div><div className="moderation-actions"><button onClick={() => moderateComment.mutate({ commentId: comment.id, action: "hide" })} disabled={moderateComment.isPending}>Ocultar</button><button onClick={() => moderateComment.mutate({ commentId: comment.id, action: "remove" })} disabled={moderateComment.isPending}>Remover</button></div></article>)}</section></div>
      <p className="admin-note">Contagens ajustadas pela administração alteram apenas o número exibido: seguidores e curtidas reais permanecem intactos e nenhuma ação ou notificação falsa é criada. Limpe o ajuste para voltar às contagens reais.</p>
    </main>
  </div>;
}
