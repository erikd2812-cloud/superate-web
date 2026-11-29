"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  deleteCommunityMessage,
  editCommunityMessage,
  markCommunityChatRead,
  pinCommunityMessage,
  sendCommunityMessage,
  setCommunityUserRestriction,
  toggleCommunityReaction,
} from "@/app/actions/community-chat";
import styles from "./community-chat.module.css";

type ChatMessage = {
  id: number;
  author_user_id: string;
  author_username: string;
  author_is_admin: boolean;
  body: string | null;
  reply_to_id: number | null;
  is_announcement: boolean;
  pinned_at: string | null;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
};

type Reaction = { message_id: number; user_id: string; emoji: string };
type Member = { user_id: string; username: string; muted_until: string | null; blocked_at: string | null };

const EMOJIS = ["👍", "❤️", "😂", "👏", "🔥", "🎉", "🤔", "🙏", "😮"];

function Crown() {
  return (
    <svg className={styles.crown} viewBox="0 0 20 18" aria-label="Administrador" role="img">
      <path d="M2 5.2 6.1 8.4 9.9 2l4 6.4L18 5.2l-1.7 9.1H3.7L2 5.2Z" fill="currentColor" />
      <path d="M4.1 16h11.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function timeLabel(value: string) {
  return new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("es", { day: "numeric", month: "short" }).format(new Date(value));
}

export default function CommunityChat({
  initialMessages,
  initialReactions,
  currentUserId,
  isAdmin,
  currentUsername,
  members,
  mutedUntil,
}: {
  initialMessages: ChatMessage[];
  initialReactions: Reaction[];
  currentUserId: string;
  isAdmin: boolean;
  currentUsername: string;
  members: Member[];
  mutedUntil: string | null;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState(initialMessages);
  const [reactions, setReactions] = useState(initialReactions);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [hasNewMessages, setHasNewMessages] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(initialMessages.length === 100);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);

  const pinnedMessages = useMemo(
    () => messages.filter((message) => message.pinned_at && !message.deleted_at),
    [messages],
  );
  const visibleMembers = useMemo(
    () => members.filter((member) => member.username.toLowerCase().includes(memberSearch.toLowerCase())),
    [members, memberSearch],
  );
  const replyMessage = replyTo === null ? null : messages.find((message) => message.id === replyTo) ?? null;

  const markRead = useCallback(() => {
    void markCommunityChatRead();
    setHasNewMessages(false);
  }, []);

  useEffect(() => {
    setMessages(initialMessages);
    setReactions(initialReactions);
  }, [initialMessages, initialReactions]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
    markRead();
  }, [markRead]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("community-group-chat")
      .on("postgres_changes", { event: "*", schema: "public", table: "community_messages" }, (payload) => {
        const row = (payload.new ?? payload.old) as ChatMessage;
        if (!row?.id) return;
        setMessages((current) => {
          const index = current.findIndex((item) => item.id === row.id);
          if (index >= 0) {
            const next = [...current];
            next[index] = { ...next[index], ...row };
            return next;
          }
          if (payload.eventType === "INSERT") {
            if (row.author_user_id !== currentUserId && !nearBottomRef.current) {
              setHasNewMessages(true);
            } else {
              requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
              markRead();
            }
            return [...current, row].sort((a, b) => a.created_at.localeCompare(b.created_at));
          }
          return current;
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "community_message_reactions" }, (payload) => {
        const row = (payload.new ?? payload.old) as Reaction;
        if (!row?.message_id || !row?.user_id || !row?.emoji) return;
        setReactions((current) => {
          const exists = current.some((item) => item.message_id === row.message_id && item.user_id === row.user_id && item.emoji === row.emoji);
          if (payload.eventType === "DELETE") {
            return current.filter((item) => !(item.message_id === row.message_id && item.user_id === row.user_id && item.emoji === row.emoji));
          }
          return exists ? current : [...current, row];
        });
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [currentUserId, markRead]);

  async function loadOlderMessages() {
    const oldest = messages[0];
    if (!oldest || loadingOlder) return;
    const container = scrollRef.current;
    const previousHeight = container?.scrollHeight ?? 0;
    setLoadingOlder(true);
    const supabase = createClient();
    const { data, error: loadError } = await supabase
      .from("community_messages")
      .select("id, author_user_id, author_username, author_is_admin, body, reply_to_id, is_announcement, pinned_at, created_at, edited_at, deleted_at")
      .lt("id", oldest.id)
      .order("id", { ascending: false })
      .limit(100);
    setLoadingOlder(false);
    if (loadError) {
      setError("No se pudieron cargar los mensajes anteriores.");
      return;
    }
    const older = ((data ?? []) as ChatMessage[]).reverse();
    const olderIds = older.map((message) => message.id);
    const { data: olderReactions } = olderIds.length
      ? await supabase.from("community_message_reactions").select("message_id, user_id, emoji").in("message_id", olderIds)
      : { data: [] };
    setReactions((current) => [...current, ...(olderReactions ?? [])]);
    setMessages((current) => [...older, ...current]);
    setHasMoreMessages(older.length === 100);
    requestAnimationFrame(() => {
      if (container) container.scrollTop += container.scrollHeight - previousHeight;
    });
  }

  function handleScroll() {
    const element = scrollRef.current;
    if (!element) return;
    const atBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 120;
    nearBottomRef.current = atBottom;
    if (atBottom) markRead();
  }

  async function submitMessage() {
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true);
    setError("");
    const result = await sendCommunityMessage(body, replyTo, isAdmin && announcement);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDraft("");
    setReplyTo(null);
    setAnnouncement(false);
    router.refresh();
  }

  async function saveEdit(messageId: number) {
    setBusy(true);
    setError("");
    const result = await editCommunityMessage(messageId, editDraft);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setEditingId(null);
    setEditDraft("");
    router.refresh();
  }

  async function removeMessage(messageId: number) {
    if (!window.confirm("¿Eliminar este mensaje?")) return;
    setBusy(true);
    setError("");
    const result = await deleteCommunityMessage(messageId);
    setBusy(false);
    if (!result.ok) setError(result.error);
    else router.refresh();
  }

  async function react(messageId: number, emoji: string) {
    const result = await toggleCommunityReaction(messageId, emoji);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setReactions((current) => {
      const exists = current.some((item) => item.message_id === messageId && item.user_id === currentUserId && item.emoji === emoji);
      if (result.active && !exists) return [...current, { message_id: messageId, user_id: currentUserId, emoji }];
      if (!result.active) return current.filter((item) => !(item.message_id === messageId && item.user_id === currentUserId && item.emoji === emoji));
      return current;
    });
  }

  async function togglePin(messageId: number, pinned: boolean) {
    const result = await pinCommunityMessage(messageId, !pinned);
    if (!result.ok) setError(result.error);
    else router.refresh();
  }

  async function moderate(member: Member, action: "mute" | "unmute" | "block" | "unblock") {
    if (action === "block" && !window.confirm(`¿Bloquear a ${member.username} para impedirle participar en el chat?`)) return;
    let until: string | null = null;
    if (action === "mute") until = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const result = await setCommunityUserRestriction(member.user_id, action, until);
    if (!result.ok) setError(result.error);
    else router.refresh();
  }

  return (
    <main className={styles.page}>
      <header className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>COMUNIDAD SUPÉRATE</p>
          <h1>Chat grupal</h1>
          <p className={styles.subtitle}>Un espacio para conversar y compartir experiencias con la comunidad.</p>
        </div>
        {isAdmin ? (
          <button className={styles.secondaryButton} type="button" onClick={() => setShowMembers(!showMembers)}>
            {showMembers ? "Ocultar participantes" : "Administrar participantes"}
          </button>
        ) : null}
      </header>

      {showMembers && isAdmin ? (
        <section className={styles.membersPanel}>
          <div className={styles.membersHeading}>
            <div>
              <h2>Participantes</h2>
              <p>Silencia durante una hora o bloquea el acceso al chat.</p>
            </div>
            <input value={memberSearch} onChange={(event) => setMemberSearch(event.target.value)} placeholder="Buscar usuario" aria-label="Buscar usuario"/>
          </div>
          <div className={styles.memberList}>
            {visibleMembers.map((member) => (
              <div className={styles.memberRow} key={member.user_id}>
                <strong>{member.username}</strong>
                <div className={styles.memberActions}>
                  {member.blocked_at ? (
                    <button type="button" onClick={() => moderate(member, "unblock")}>Desbloquear</button>
                  ) : (
                    <>
                      {member.muted_until && new Date(member.muted_until) > new Date() ? (
                        <button type="button" onClick={() => moderate(member, "unmute")}>Quitar silencio</button>
                      ) : (
                        <button type="button" onClick={() => moderate(member, "mute")}>Silenciar 1 h</button>
                      )}
                      <button type="button" className={styles.dangerButton} onClick={() => moderate(member, "block")}>Bloquear</button>
                    </>
                  )}
                </div>
              </div>
            ))}
            {visibleMembers.length === 0 ? <p className={styles.empty}>No se encontraron participantes.</p> : null}
          </div>
        </section>
      ) : null}

      {pinnedMessages.length > 0 ? (
        <section className={styles.pinnedPanel} aria-label="Mensajes fijados">
          <strong>Mensajes fijados</strong>
          {pinnedMessages.map((message) => (
            <p key={message.id}>
              <span>{message.author_username}{message.author_is_admin ? " 👑" : ""}:</span> {message.body}
            </p>
          ))}
        </section>
      ) : null}

      <section className={styles.chatCard} aria-label="Conversación grupal">
        <div className={styles.chatTopbar}>
          <div className={styles.chatStatus}><span/> Chat general</div>
          <span className={styles.chatHint}>Solo mensajes de texto</span>
        </div>

        <div className={styles.messages} ref={scrollRef} onScroll={handleScroll}>
          {hasMoreMessages ? (
            <button type="button" className={styles.loadOlder} onClick={() => void loadOlderMessages()} disabled={loadingOlder}>
              {loadingOlder ? "Cargando..." : "Cargar mensajes anteriores"}
            </button>
          ) : null}
          {messages.length === 0 ? (
            <div className={styles.emptyConversation}>
              <span>✦</span>
              <h2>Inicia la conversación</h2>
              <p>Envía el primer mensaje a la comunidad Supérate.</p>
            </div>
          ) : (
            messages.map((message, index) => {
              const previous = messages[index - 1];
              const showDate = !previous || new Date(previous.created_at).toDateString() !== new Date(message.created_at).toDateString();
              const isOwn = message.author_user_id === currentUserId;
              const canDelete = isOwn || isAdmin;
              const reply = message.reply_to_id ? messages.find((item) => item.id === message.reply_to_id) : null;
              const messageReactions = reactions.filter((item) => item.message_id === message.id);
              const grouped = EMOJIS.map((emoji) => ({
                emoji,
                count: messageReactions.filter((item) => item.emoji === emoji).length,
                active: messageReactions.some((item) => item.emoji === emoji && item.user_id === currentUserId),
              })).filter((item) => item.count > 0);

              return (
                <div key={message.id}>
                  {showDate ? <div className={styles.dateDivider}><span>{dateLabel(message.created_at)}</span></div> : null}
                  <article className={`${styles.message} ${isOwn ? styles.ownMessage : ""} ${message.is_announcement ? styles.announcement : ""}`}>
                    <div className={styles.messageMeta}>
                      <strong>{message.author_username}</strong>
                      {message.author_is_admin ? <Crown/> : null}
                      {message.is_announcement ? <span className={styles.announcementTag}>Comunicado</span> : null}
                      <time dateTime={message.created_at}>{timeLabel(message.created_at)}</time>
                    </div>
                    {reply ? (
                      <div className={styles.replyQuote}>
                        <strong>{reply.author_username}{reply.author_is_admin ? " 👑" : ""}</strong>
                        <span>{reply.deleted_at ? "Mensaje eliminado" : reply.body}</span>
                      </div>
                    ) : null}
                    {editingId === message.id ? (
                      <div className={styles.editBox}>
                        <textarea value={editDraft} onChange={(event) => setEditDraft(event.target.value)} maxLength={2000}/>
                        <div><button type="button" onClick={() => saveEdit(message.id)} disabled={busy}>Guardar</button><button type="button" onClick={() => setEditingId(null)}>Cancelar</button></div>
                      </div>
                    ) : (
                      <p className={message.deleted_at ? styles.deletedText : styles.messageBody}>
                        {message.deleted_at ? "Este mensaje fue eliminado." : message.body}
                        {message.edited_at && !message.deleted_at ? <span className={styles.edited}> · Editado</span> : null}
                      </p>
                    )}
                    {!message.deleted_at ? (
                      <>
                        {grouped.length > 0 ? (
                          <div className={styles.reactions}>
                            {grouped.map((item) => <button key={item.emoji} type="button" className={item.active ? styles.reactionActive : ""} onClick={() => react(message.id, item.emoji)}>{item.emoji} {item.count}</button>)}
                          </div>
                        ) : null}
                        <div className={styles.messageActions}>
                          <div className={styles.emojiActions}>
                            {EMOJIS.map((emoji) => <button key={emoji} type="button" aria-label={`Reaccionar ${emoji}`} onClick={() => react(message.id, emoji)}>{emoji}</button>)}
                          </div>
                          <button type="button" onClick={() => { setReplyTo(message.id); setDraft(""); }}>Responder</button>
                          {isOwn ? <button type="button" onClick={() => { setEditingId(message.id); setEditDraft(message.body ?? ""); }}>Editar</button> : null}
                          {isAdmin ? <button type="button" onClick={() => togglePin(message.id, Boolean(message.pinned_at))}>{message.pinned_at ? "Desfijar" : "Fijar"}</button> : null}
                          {canDelete ? <button type="button" className={styles.deleteAction} onClick={() => removeMessage(message.id)}>Eliminar</button> : null}
                        </div>
                      </>
                    ) : null}
                  </article>
                </div>
              );
            })
          )}
          <div ref={bottomRef}/>
        </div>

        {hasNewMessages ? <button type="button" className={styles.newMessages} onClick={() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); markRead(); }}>Hay mensajes nuevos · Ver últimos</button> : null}

        <div className={styles.composer}>
          {replyMessage ? (
            <div className={styles.replyingTo}>
              <span>Respondiendo a <strong>{replyMessage.author_username}{replyMessage.author_is_admin ? " 👑" : ""}</strong></span>
              <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancelar respuesta">×</button>
            </div>
          ) : null}
          {isAdmin ? (
            <label className={styles.announcementCheck}>
              <input type="checkbox" checked={announcement} onChange={(event) => setAnnouncement(event.target.checked)}/>
              Publicar como comunicado oficial
            </label>
          ) : null}
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void submitMessage(); } }}
            placeholder={mutedUntil && new Date(mutedUntil) > new Date() ? "Tu participación está silenciada temporalmente." : "Escribe un mensaje..."}
            maxLength={2000}
            disabled={Boolean(mutedUntil && new Date(mutedUntil) > new Date())}
            aria-label="Escribe un mensaje"
          />
          <div className={styles.composerFooter}>
            <span>{draft.length}/2000 · Enter para enviar, Shift + Enter para nueva línea</span>
            <button type="button" onClick={() => void submitMessage()} disabled={busy || !draft.trim() || Boolean(mutedUntil && new Date(mutedUntil) > new Date())}>Enviar</button>
          </div>
        </div>
      </section>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      <p className={styles.identityNote}>Has iniciado sesión como <strong>{currentUsername}</strong>{isAdmin ? <> <Crown/></> : null}.</p>
    </main>
  );
}
