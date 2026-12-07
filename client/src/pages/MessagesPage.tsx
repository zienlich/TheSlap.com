import { trpc } from "@/lib/trpc";
import { ArrowLeft, BadgeCheck, Camera, Download, LoaderCircle, MessageCircle, Mic, Pause, Play, Search, Send, Trash2, UserRound, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { toast } from "sonner";
import { uploadMedia } from "@/lib/media";

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
}
function Avatar({ name, url, online = false }: { name: string; url?: string | null; online?: boolean }) {
  return <span className="chat-avatar">{url ? <img src={url} alt="" /> : initials(name)}{online && <i className="presence-dot" role="img" aria-label="Online" />}</span>;
}
function AudioMessage({ src, mine }: { src: string; mine: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const format = (value: number) => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, "0")}`;
  const bars = Array.from({ length: 36 }, (_, i) => 7 + ((i * 17 + src.length * 13) % 18));
  return <div className={`dm-audio-player ${mine ? "mine" : "theirs"}`}>
    <audio ref={audio} src={src} preload="metadata" onLoadedMetadata={e => setDuration(e.currentTarget.duration || 0)} onTimeUpdate={e => setTime(e.currentTarget.currentTime)} onEnded={() => setPlaying(false)} />
    <button type="button" className="dm-audio-play" aria-label={playing ? "Pausar áudio" : "Reproduzir áudio"} onClick={() => { const el = audio.current; if (!el) return; if (el.paused) { void el.play(); setPlaying(true); } else { el.pause(); setPlaying(false); } }}>{playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}</button>
    <button type="button" className="dm-audio-wave" aria-label="Avançar ou voltar no áudio" onClick={event => { const el = audio.current; if (!el || !duration) return; const rect = event.currentTarget.getBoundingClientRect(); el.currentTime = Math.max(0, Math.min(duration, ((event.clientX - rect.left) / rect.width) * duration)); setTime(el.currentTime); }}>{bars.map((height, i) => <i key={i} style={{ height, opacity: i / bars.length <= time / (duration || 1) ? 1 : .42 }} />)}</button>
    <span className="dm-audio-time">{format(playing ? time : duration || time)}</span>
  </div>;
}

export default function MessagesPage() {
  const params = useParams<{ username?: string; groupId?: string }>();
  const username = (params.username ?? "").toLowerCase();
  const hasGroupRoute = params.groupId !== undefined;
  const parsedGroupId = hasGroupRoute ? Number(params.groupId) : null;
  const isGroupThread = Number.isSafeInteger(parsedGroupId) && Number(parsedGroupId) > 0;
  const activeGroupId = isGroupThread ? Number(parsedGroupId) : null;
  const activeThread = !!username || hasGroupRoute;
  const [, navigate] = useLocation();
  const me = trpc.auth.me.useQuery();
  const conversations = trpc.messages.conversations.useQuery(undefined, { enabled: !!me.data, refetchInterval: 12000 });
  const groupConversations = trpc.messages.groupConversations.useQuery(undefined, { enabled: !!me.data, refetchInterval: 12000 });
  const friendSuggestions = trpc.users.chatSuggestions.useQuery(undefined, { enabled: !!me.data, refetchInterval: 15_000, refetchOnWindowFocus: true });
  const thread = trpc.messages.thread.useQuery({ username: username || "___" }, { enabled: !!me.data && !!username && !isGroupThread, refetchInterval: 5000 });
  const groupThread = trpc.messages.groupThread.useQuery({ groupId: activeGroupId ?? -1 }, { enabled: !!me.data && isGroupThread, refetchInterval: 5000 });
  const utils = trpc.useUtils();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const recorder = useState<{ current: MediaRecorder | null }>({ current: null })[0];
  const [deletePrompt, setDeletePrompt] = useState<number | null>(null);
  const [deleteConversationPrompt, setDeleteConversationPrompt] = useState<number | null>(null);
  const [mediaViewer, setMediaViewer] = useState<{ url: string; type: "image" | "video" } | null>(null);
  const [replyingTo, setReplyingTo] = useState<number | null>(null);
  const swipeStart = useRef<{ id: number; x: number; y: number } | null>(null);
  const conversationHoldTimer = useRef<number | null>(null);
  const longPressActivated = useRef(false);
  const suppressHoldClick = useRef(false);
  const searchTermRef = useRef<HTMLInputElement>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setSearchQuery(searchTerm.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);
  useEffect(() => {
    setReplyingTo(null);
    setDeletePrompt(null);
    setDeleteConversationPrompt(null);
    setText("");
  }, [username, params.groupId]);
  const search = trpc.users.search.useQuery({ query: searchQuery.length >= 2 ? searchQuery : "xx" }, { enabled: !!me.data && searchQuery.length >= 2 });
  const markRead = trpc.messages.markRead.useMutation({ onSuccess: async () => { await utils.messages.conversations.invalidate(); } });
  const markGroupRead = trpc.messages.markGroupRead.useMutation({ onSuccess: async () => { await utils.messages.groupConversations.invalidate(); } });
  const deleteConversation = trpc.messages.deleteConversation.useMutation({
    onSuccess: async (_result, variables) => {
      const target = conversations.data?.find(item => item.peer.id === variables.peerId)?.peer;
      setDeleteConversationPrompt(null);
      await utils.messages.conversations.invalidate();
      if (target?.username) {
        await utils.messages.thread.invalidate({ username: target.username });
        if (!isGroupThread && username === target.username) navigate("/messages");
      }
    },
    onError: error => toast.error(error.message),
  });
  useEffect(() => {
    if (me.data && username && thread.data && !isGroupThread) markRead.mutate({ username });
  }, [me.data?.id, username, isGroupThread, thread.data?.messages.at(-1)?.id]);
  useEffect(() => {
    if (me.data && activeGroupId && groupThread.data) markGroupRead.mutate({ groupId: activeGroupId });
  }, [me.data?.id, activeGroupId, groupThread.data?.messages.at(-1)?.id]);
  const send = trpc.messages.send.useMutation({
    onSuccess: async () => {
      setText(""); setReplyingTo(null);
      await Promise.all([utils.messages.thread.invalidate({ username }), utils.messages.conversations.invalidate()]);
    },
    onError: error => toast.error(error.message),
  });
  const remove = trpc.messages.delete.useMutation({ onSuccess: async () => { await Promise.all([utils.messages.thread.invalidate({ username }), utils.messages.conversations.invalidate()]); }, onError: error => toast.error(error.message) });
  const sendGroup = trpc.messages.sendGroup.useMutation({ onSuccess: async (_result, variables) => { setText(""); await Promise.all([utils.messages.groupThread.invalidate({ groupId: variables.groupId }), utils.messages.groupConversations.invalidate()]); }, onError: error => toast.error(error.message) });
  const removeGroup = trpc.messages.deleteGroupMessage.useMutation({ onSuccess: async (_result, variables) => { await Promise.all([utils.messages.groupThread.invalidate({ groupId: variables.groupId }), utils.messages.groupConversations.invalidate()]); }, onError: error => toast.error(error.message) });
  const selectedPeer = isGroupThread ? undefined : thread.data?.peer;
  const selectedGroup = isGroupThread ? groupThread.data?.group : undefined;
  const currentUserId = me.data?.id ?? -1;
  const currentUsername = me.data?.username ?? null;
  const threadMessages = isGroupThread
    ? (groupThread.data?.messages ?? []).map(message => ({ ...message, mediaUrl: null, mediaType: null, replyToId: null }))
    : thread.data?.messages ?? [];
  const existingPeerIds = new Set(conversations.data?.map(item => item.peer.id) ?? []);
  const suggestedPeople = (friendSuggestions.data ?? []).filter(person => !existingPeerIds.has(person.id));
  const conversationItems = [
    ...(conversations.data ?? []).map(item => ({
      key: `dm-${item.peer.id}`, peerId: item.peer.id, href: `/messages/${item.peer.username ?? ""}`, title: item.peer.name ?? `@${item.peer.username ?? ""}`,
      avatarName: item.peer.name ?? item.peer.username ?? "Pessoa", avatarUrl: item.peer.avatarUrl, isVerified: item.peer.isVerified,
      isBot: item.peer.isBot, isOnline: item.peer.isOnline, preview: `${item.latestMessage.senderId === currentUserId ? "Você: " : ""}${item.latestMessage.content || (item.latestMessage.mediaType === "image" ? "Foto" : item.latestMessage.mediaType === "video" ? "Vídeo" : item.latestMessage.mediaType === "audio" ? "Áudio" : "Mensagem")}`,
      unreadCount: item.unreadCount, active: !isGroupThread && username === item.peer.username, sortTime: new Date(item.latestMessage.createdAt).getTime(),
    })),
    ...(groupConversations.data ?? []).map(item => ({
      key: `group-${item.groupId}`, peerId: null, href: `/messages/group/${item.groupId}`, title: item.name, avatarName: item.name, avatarUrl: null,
      isVerified: false, isBot: false, isOnline: false,
      preview: item.latestMessage?.content ? `${item.latestMessage.senderId === currentUserId ? "Você: " : `${item.latestMessage.senderName ?? "Participante"}: `}${item.latestMessage.content}` : `${item.memberCount} participantes · Grupo criado`,
      unreadCount: item.unreadCount, active: isGroupThread && activeGroupId === item.groupId,
      sortTime: new Date(item.latestMessage?.createdAt ?? item.createdAt).getTime(),
    })),
  ].sort((a, b) => b.sortTime - a.sortTime);

  if (me.isLoading) return <div className="profile-loading"><LoaderCircle className="spin" /> Carregando chat…</div>;
  if (!me.data) return <main className="profile-screen"><Link href="/" className="auth-back"><ArrowLeft size={17} /> Voltar ao mural</Link><section className="empty-feed"><MessageCircle size={30} /><h1>Entre para usar o chat</h1><p>Faça login para conversar em particular com outras pessoas.</p><Link href="/login" className="button-pop">Entrar</Link></section></main>;

  const renderMessages = () => threadMessages.length ? threadMessages.map(message => {
    const mine = message.senderId === currentUserId;
    return <article key={message.id} className={`chat-bubble ${mine ? "mine" : "theirs"}`}
      onPointerDown={event => { const target = event.target as HTMLElement; if (target.closest("button,audio,video,.dm-audio-player")) return; swipeStart.current = { id: message.id, x: event.clientX, y: event.clientY }; }}
      onPointerUp={event => { const start = swipeStart.current; swipeStart.current = null; if (!start || start.id !== message.id) return; const dx = event.clientX - start.x, dy = event.clientY - start.y; if (Math.abs(dx) < 65 || Math.abs(dx) < Math.abs(dy) * 1.25) return; if (dx < 0 && mine) setDeletePrompt(message.id); else if (dx > 0 && !isGroupThread) { setReplyingTo(message.id); document.querySelector<HTMLTextAreaElement>(".chat-composer textarea")?.focus(); } }}
      onPointerCancel={() => { swipeStart.current = null; }} onContextMenu={event => event.preventDefault()}>
      {isGroupThread && "senderName" in message && <small className="group-message-author">{message.senderName || ("senderUsername" in message ? `@${message.senderUsername}` : "Participante")}</small>}
      {message.mediaType === "image" && message.mediaUrl && <button className="dm-media-open" aria-label="Abrir foto" onClick={() => setMediaViewer({ url: message.mediaUrl!, type: "image" })}><img className="dm-media" src={message.mediaUrl} alt="Foto enviada — toque para abrir" /></button>}
      {message.mediaType === "video" && message.mediaUrl && <button className="dm-media-open" aria-label="Abrir vídeo" onClick={() => setMediaViewer({ url: message.mediaUrl!, type: "video" })}><video className="dm-media" src={message.mediaUrl} muted playsInline preload="metadata" /><span className="dm-video-play">▶</span></button>}
      {message.mediaType === "audio" && message.mediaUrl && <AudioMessage src={message.mediaUrl} mine={mine} />}
      {message.replyToId && <small className="dm-reply-ref">↪ {threadMessages.find(item => item.id === message.replyToId)?.content || (threadMessages.find(item => item.id === message.replyToId)?.mediaType === "image" ? "Foto" : threadMessages.find(item => item.id === message.replyToId)?.mediaType === "video" ? "Vídeo" : threadMessages.find(item => item.id === message.replyToId)?.mediaType === "audio" ? "Áudio" : "Mensagem")}</small>}
      {message.content && <p>{message.content}</p>}
      <time>{new Date(message.createdAt).toLocaleString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</time>
      {mine && deletePrompt === message.id && <button className="dm-delete" aria-label="Apagar mensagem" title="Apagar mensagem" onClick={() => { if (isGroupThread && activeGroupId) removeGroup.mutate({ groupId: activeGroupId, id: message.id }); else remove.mutate({ id: message.id }); setDeletePrompt(null); }}><Trash2 size={17} /></button>}
    </article>;
  }) : <div className="chat-first-message">{isGroupThread ? "O grupo foi criado. Envie a primeira mensagem!" : "Essa conversa é nova. Diga oi!"}</div>;

  return <div className="site-shell">
    <header className="masthead"><div className="masthead-inner"><Link href="/" className="brand"><span className="brand-spark"><MessageCircle size={21} /></span><span>TheSlap<span className="brand-dot">.</span><small>CHAT</small></span></Link><Link href="/" className="account-links back-short"><ArrowLeft size={15} /> Mural</Link></div></header>
    <main className="messages-screen">
      <div className="section-ribbon"><span>CONVERSAS</span><strong>Bate-papo privado</strong></div>
      <div className={`messages-layout ${activeThread ? "has-active-thread" : ""}`}>
        <aside className="conversation-sidebar">
          <div className="chat-search"><Search size={16} /><input ref={searchTermRef} value={searchTerm} onChange={event => setSearchTerm(event.target.value)} placeholder="Encontrar alguém para conversar" aria-label="Buscar pessoa para conversar" /></div>
          {searchTerm.trim().length >= 2 && <div className="chat-search-results" aria-live="polite">{search.isFetching ? <small>Buscando…</small> : search.data?.length ? search.data.filter(user => user.username !== currentUsername).map(user => <button key={user.id} disabled={user.isBot} onClick={() => { navigate(`/messages/${user.username}`); setSearchTerm(""); setSearchQuery(""); }}><Avatar name={user.name ?? user.username ?? "Pessoa"} url={user.avatarUrl} /><span><b>{user.name ?? `@${user.username}`}</b><small>@{user.username}</small></span><MessageCircle size={15} /></button>) : <small>Ninguém encontrado.</small>}</div>}
          <div className="conversation-heading-row"><h2>Conversas</h2></div>
          {conversations.isLoading || groupConversations.isLoading ? <div className="chat-empty"><LoaderCircle className="spin" size={20} /></div> : conversationItems.length ? <div className="conversation-list">{conversationItems.map(item => <div key={item.key} className="conversation-row"
            onPointerDown={event => {
              if (item.peerId === null || (event.target as HTMLElement).closest("button")) return;
              if (conversationHoldTimer.current !== null) window.clearTimeout(conversationHoldTimer.current);
              longPressActivated.current = false;
              conversationHoldTimer.current = window.setTimeout(() => {
                setDeleteConversationPrompt(item.peerId);
                longPressActivated.current = true;
                conversationHoldTimer.current = null;
              }, 3000);
            }}
            onPointerUp={() => {
              if (conversationHoldTimer.current !== null) { window.clearTimeout(conversationHoldTimer.current); conversationHoldTimer.current = null; }
              if (longPressActivated.current) {
                suppressHoldClick.current = true;
                longPressActivated.current = false;
                window.setTimeout(() => { suppressHoldClick.current = false; }, 500);
              }
            }}
            onPointerCancel={() => { if (conversationHoldTimer.current !== null) window.clearTimeout(conversationHoldTimer.current); conversationHoldTimer.current = null; longPressActivated.current = false; }}
            onContextMenu={event => event.preventDefault()}
            onClickCapture={event => { if (suppressHoldClick.current) { event.preventDefault(); event.stopPropagation(); suppressHoldClick.current = false; } }}>
            <Link href={item.href} className={`conversation-item ${item.active ? "selected" : ""}`} onClick={() => setDeleteConversationPrompt(null)}>
              <Avatar name={item.avatarName} url={item.avatarUrl} online={item.isOnline} />
              <span className="conversation-copy"><b>{item.title}{item.isVerified && <BadgeCheck size={13} className="verified-mark" />}</b><small>{item.preview}</small></span>
              {item.unreadCount > 0 && <span className="chat-unread">{item.unreadCount}</span>}
            </Link>
            {item.peerId !== null && deleteConversationPrompt === item.peerId && <button type="button" className="conversation-delete" aria-label={`Excluir conversa com ${item.title}`} title="Excluir conversa" disabled={deleteConversation.isPending} onPointerDown={event => event.stopPropagation()} onClick={event => { event.preventDefault(); event.stopPropagation(); deleteConversation.mutate({ peerId: item.peerId! }); }}><Trash2 size={17} /></button>}
          </div>)}</div> : <div className="chat-empty"><UserRound size={23} /><p>Suas conversas vão aparecer aqui.</p><small>Busque alguém abaixo para começar.</small></div>}
          <section className="chat-recommendations" aria-label="Sugestões de pessoas para conversar">
            <h2>Sugeridos</h2>
            {friendSuggestions.isLoading || conversations.isLoading ? <div className="chat-empty"><LoaderCircle className="spin" size={20} /></div> : friendSuggestions.error ? <div className="chat-empty"><small>Não foi possível carregar as sugestões.</small></div> : suggestedPeople.length ? <div className="conversation-list">{suggestedPeople.map(person => {
              const active = !isGroupThread && username === person.username;
              return <Link key={person.id} href={`/messages/${person.username}`} className={`conversation-item ${active ? "selected" : ""}`}>
                <Avatar name={person.name ?? person.username ?? "Pessoa"} url={person.avatarUrl} online={person.isOnline} />
                <span className="conversation-copy"><b>{person.name ?? `@${person.username}`}{person.isVerified && <BadgeCheck size={13} className="verified-mark" />}</b><small>Começar conversa</small></span>
                <MessageCircle size={15} />
              </Link>;
            })}</div> : <div className="chat-empty"><UserRound size={20} /><p>Não há novas sugestões por enquanto.</p><small>As pessoas com quem você já conversa aparecem acima.</small></div>}
          </section>
        </aside>
        <section className="chat-thread">
          {!activeThread ? <div className="chat-placeholder"><MessageCircle size={35} /><h2>Seu espaço de conversa</h2><p>Escolha uma conversa ou encontre alguém para mandar uma mensagem.</p></div>
            : hasGroupRoute ? !isGroupThread || groupThread.error ? <div className="chat-placeholder"><p>Não foi possível abrir esse grupo.</p><Link href="/messages">Voltar às mensagens</Link></div>
              : groupThread.isLoading || !selectedGroup ? <div className="chat-placeholder"><LoaderCircle className="spin" /></div>
                : <>
                  <header className="chat-thread-header"><Link href="/messages" className="chat-thread-back" aria-label="Voltar à caixa de entrada"><ArrowLeft size={20} /></Link><Avatar name={selectedGroup.name} /><div><b>{selectedGroup.name}</b><small className="chat-group-meta">{selectedGroup.memberCount} participantes{groupThread.data?.members.length ? ` · ${groupThread.data.members.map(member => member.name ?? `@${member.username}`).join(", ")}` : ""}</small></div></header>
                  <div className="chat-message-list">{renderMessages()}</div>
                  <form className="chat-composer" onSubmit={event => { event.preventDefault(); if (text.trim() && activeGroupId) sendGroup.mutate({ groupId: activeGroupId, content: text }); }}><textarea value={text} onChange={event => setText(event.target.value)} maxLength={2000} rows={2} placeholder="Escreva uma mensagem para o grupo…" aria-label="Escreva uma mensagem para o grupo" /><button type="submit" disabled={!text.trim() || sendGroup.isPending} aria-label="Enviar mensagem para o grupo">{sendGroup.isPending ? <LoaderCircle className="spin" size={18} /> : <Send size={18} />}</button></form>
                </>
            : thread.isLoading ? <div className="chat-placeholder"><LoaderCircle className="spin" /></div> : thread.error ? <div className="chat-placeholder"><p>Não foi possível abrir essa conversa.</p><Link href="/messages">Voltar às mensagens</Link></div> : selectedPeer ? <>
                  <header className="chat-thread-header"><Link href="/messages" className="chat-thread-back" aria-label="Voltar à caixa de entrada"><ArrowLeft size={20} /></Link><Avatar name={selectedPeer.name ?? selectedPeer.username ?? "Pessoa"} url={selectedPeer.avatarUrl} online={selectedPeer.isOnline} /><div><Link href={`/u/${selectedPeer.username}`} className="chat-profile-name"><b>{selectedPeer.name ?? `@${selectedPeer.username}`}{selectedPeer.isVerified && <BadgeCheck size={14} className="verified-mark" />}</b></Link><small>{selectedPeer.isOnline ? <span className="chat-online-label">online</span> : `@${selectedPeer.username}`}</small></div></header>
              <div className="chat-message-list">{renderMessages()}</div>
              {mediaViewer && <div className="dm-viewer" role="dialog" aria-modal="true" aria-label="Visualizador de mídia" onClick={() => setMediaViewer(null)}><button className="dm-viewer-close" aria-label="Fechar" onClick={() => setMediaViewer(null)}><X /></button><a className="dm-viewer-save" href={mediaViewer.url} download onClick={event => event.stopPropagation()}><Download size={17} /> Salvar mídia</a>{mediaViewer.type === "image" ? <img src={mediaViewer.url} alt="Foto ampliada" onClick={event => event.stopPropagation()} /> : <video src={mediaViewer.url} controls autoPlay playsInline onClick={event => event.stopPropagation()} />}</div>}
              {selectedPeer.isBot ? <div className="chat-bot-notice">Este perfil não recebe mensagens privadas.</div> : <form className="chat-composer" onSubmit={event => { event.preventDefault(); if (text.trim()) send.mutate({ username, content: text, replyToId: replyingTo ?? undefined }); }}>
                {replyingTo !== null && <div className="dm-reply-banner">Respondendo: {threadMessages.find(message => message.id === replyingTo)?.content || (threadMessages.find(message => message.id === replyingTo)?.mediaType === "image" ? "Foto" : threadMessages.find(message => message.id === replyingTo)?.mediaType === "video" ? "Vídeo" : threadMessages.find(message => message.id === replyingTo)?.mediaType === "audio" ? "Áudio" : "Mensagem")}<button type="button" aria-label="Cancelar resposta" onClick={() => setReplyingTo(null)}><X size={16} /></button></div>}
                <label className="dm-attach" aria-label="Enviar foto ou vídeo"><Camera size={19} /><input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={async event => { const file = event.target.files?.[0]; if (!file) return; setBusy(true); try { const media = await uploadMedia(file, "message"); send.mutate({ username, content: "", mediaUrl: media.url, mediaType: media.mediaType as "image" | "video" }); } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao enviar arquivo"); } finally { setBusy(false); event.currentTarget.value = ""; } }} /></label>
                <button type="button" className="dm-mic" aria-label={recording ? "Parar gravação" : "Gravar áudio"} onClick={async () => { try { if (recording) { recorder.current?.stop(); setRecording(false); return; } const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); const mediaRecorder = new MediaRecorder(stream); recorder.current = mediaRecorder; const chunks: BlobPart[] = []; mediaRecorder.ondataavailable = event => chunks.push(event.data); mediaRecorder.onstop = async () => { stream.getTracks().forEach(track => track.stop()); const file = new File(chunks, `audio-${Date.now()}.webm`, { type: mediaRecorder.mimeType || "audio/webm" }); setBusy(true); try { const media = await uploadMedia(file, "message"); send.mutate({ username, content: "", mediaUrl: media.url, mediaType: "audio" }); } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao enviar áudio"); } finally { setBusy(false); } }; mediaRecorder.start(); setRecording(true); } catch { toast.error("Permita acesso ao microfone para gravar áudio."); } }}><Mic size={19} /></button>
                <textarea value={text} onChange={event => setText(event.target.value)} maxLength={2000} rows={2} placeholder={recording ? "Gravando áudio…" : "Escreva uma mensagem…"} aria-label="Escreva uma mensagem" />
                <button type="submit" disabled={!text.trim() || send.isPending || busy} aria-label="Enviar mensagem">{send.isPending || busy ? <LoaderCircle className="spin" size={18} /> : <Send size={18} />}</button>
              </form>}
            </> : null}
        </section>
      </div>
    </main>
  </div>;
}
