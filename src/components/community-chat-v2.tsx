"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  assignCommunityBadge, createCommunityBadge, deleteCommunityBadge,
  deleteCommunityMessage, editCommunityMessage, markCommunityChatRead,
  sendCommunityMessage, setCommunityMessageFlags, setCommunityUserRestriction,
  toggleCommunityReaction, unassignCommunityBadge, updateCommunityBadge,
} from "@/app/actions/community-chat";
import { renderCommunityMessage } from "@/lib/community-chat-format";
import styles from "./community-chat.module.css";

type Message = {
  id: number; author_user_id: string; author_username: string; author_is_admin: boolean;
  body: string | null; reply_to_id: number | null; is_announcement: boolean;
  pinned_at: string | null; created_at: string; edited_at: string | null; deleted_at: string | null;
};
type Reaction = { message_id: number; user_id: string; emoji: string };
type Member = { user_id: string; username: string; muted_until: string | null; blocked_at: string | null };
type Badge = { id: number; name: string; color: string };
type Assignment = { user_id: string; badge_id: number };
const EMOJIS = ["👍", "❤️", "😂", "👏", "🔥", "🎉", "🤔", "🙏", "😮"];
const SELECT_MESSAGE = "id, author_user_id, author_username, author_is_admin, body, reply_to_id, is_announcement, pinned_at, created_at, edited_at, deleted_at";

function safeDate(value: string | null | undefined, options: Intl.DateTimeFormatOptions) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("es", options).format(date);
}
function Crown() {
  return <svg className={styles.crown} viewBox="0 0 20 18" aria-label="Administrador" role="img"><path d="M2 5.2 6.1 8.4 9.9 2l4 6.4L18 5.2l-1.7 9.1H3.7L2 5.2Z" fill="currentColor"/><path d="M4.1 16h11.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>;
}
function UserBadges({ userId, assignments, catalog, onRemove }: {
  userId: string; assignments: Assignment[]; catalog: Badge[]; onRemove?: (badge: Badge) => void;
}) {
  return <span className={styles.memberBadges}>{assignments.filter(a => a.user_id === userId).map(a => {
    const badge = catalog.find(b => b.id === a.badge_id);
    return badge ? <span key={badge.id} className={styles.userBadge} style={{color:badge.color,borderColor:badge.color,backgroundColor:badge.color+"18"}}>
      {badge.name}{onRemove ? <button type="button" aria-label={"Retirar "+badge.name} onClick={() => onRemove(badge)}>×</button> : null}
    </span> : null;
  })}</span>;
}

export default function CommunityChatV2({ currentUserId, currentUsername, isAdmin, canManageCommunications, mutedUntil, supabaseUrl, supabasePublishableKey }: {
  currentUserId: string; currentUsername: string; isAdmin: boolean; canManageCommunications: boolean; mutedUntil: string | null;
  supabaseUrl: string; supabasePublishableKey: string;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [pinned, setPinned] = useState<Message[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [badges, setBadges] = useState<Badge[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [showMembers, setShowMembers] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [badgeSelections, setBadgeSelections] = useState<Record<string,string>>({});
  const [newBadgeName, setNewBadgeName] = useState("");
  const [newBadgeColor, setNewBadgeColor] = useState("#E7B83F");
  const [badgeDrafts, setBadgeDrafts] = useState<Record<number,{name:string;color:string}>>({});
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [newMessages, setNewMessages] = useState(false);
  const [realtimeState, setRealtimeState] = useState("Conectando…");
  const [now, setNow] = useState<number | null>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const editRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const muted = !isAdmin && !!mutedUntil && (now === null || new Date(mutedUntil).getTime() > now);

  const loadData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setLoadError("");
    try {
      const supabase = createClient(supabaseUrl, supabasePublishableKey);
      const [messageResult, pinnedResult, badgeResult, assignmentResult, memberResult] = await Promise.all([
        supabase.from("community_messages").select(SELECT_MESSAGE).order("id",{ascending:false}).limit(100),
        supabase.from("community_messages").select(SELECT_MESSAGE).not("pinned_at","is",null).is("deleted_at",null).order("pinned_at",{ascending:false}).limit(100),
        supabase.from("community_badges").select("id,name,color").order("name"),
        supabase.from("community_user_badges").select("user_id,badge_id"),
        isAdmin ? supabase.rpc("community_get_members") : Promise.resolve({data:[],error:null}),
      ]);
      if (messageResult.error) throw messageResult.error;
      if (pinnedResult.error) throw pinnedResult.error;
      if (badgeResult.error) throw badgeResult.error;
      if (assignmentResult.error) throw assignmentResult.error;
      if (memberResult.error) throw memberResult.error;
      const rows = (messageResult.data ?? []).slice().reverse() as Message[];
      setMessages(rows);
      setPinned((pinnedResult.data ?? []) as Message[]);
      setBadges((badgeResult.data ?? []) as Badge[]);
      setAssignments((assignmentResult.data ?? []) as Assignment[]);
      setMembers(Array.isArray(memberResult.data) ? memberResult.data as Member[] : []);
      setHasMore(rows.length === 100);
      const ids = rows.map(row => row.id);
      if (ids.length) {
        const {data: reactionRows, error: reactionError} = await supabase.from("community_message_reactions").select("message_id,user_id,emoji").in("message_id",ids);
        if (reactionError) throw reactionError;
        setReactions((reactionRows ?? []) as Reaction[]);
      } else setReactions([]);
      void markCommunityChatRead();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "No se pudo cargar el chat.";
      setLoadError(message || "No se pudo cargar el chat.");
    } finally {
      setLoading(false);
    }
  }, [isAdmin, supabasePublishableKey, supabaseUrl]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadData(true); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);
  useEffect(() => {
    let supabase: ReturnType<typeof createClient> | null = null;
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null = null;
    let errorTimer: number | null = null;
    try {
      // Realtime is optional for the chat to render. A browser-client setup
      // failure must not crash the entire route after its first paint.
      supabase = createClient(supabaseUrl, supabasePublishableKey);
      channel = supabase.channel("community-chat-v2")
        .on("postgres_changes",{event:"*",schema:"public",table:"community_messages"},payload => {
          const row = (payload.new ?? payload.old) as Partial<Message>;
          if (payload.eventType === "INSERT" && row.author_user_id !== currentUserId && !nearBottom.current) setNewMessages(true);
          void loadData(false);
        })
        .on("postgres_changes",{event:"*",schema:"public",table:"community_message_reactions"},() => { void loadData(false); })
        .on("postgres_changes",{event:"*",schema:"public",table:"community_badges"},() => { void loadData(false); })
        .on("postgres_changes",{event:"*",schema:"public",table:"community_user_badges"},() => { void loadData(false); })
        .subscribe(status => setRealtimeState(status === "SUBSCRIBED" ? "En vivo" : status === "CHANNEL_ERROR" ? "Reconectando…" : "Conectando…"));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "No se pudo iniciar la conexión en vivo.";
      errorTimer = window.setTimeout(() => {
        setRealtimeState("Sin conexión en vivo");
        setLoadError(message || "No se pudo iniciar la conexión en vivo.");
      }, 0);
    }
    return () => {
      if (errorTimer !== null) window.clearTimeout(errorTimer);
      if (supabase && channel) void supabase.removeChannel(channel);
    };
  }, [currentUserId, loadData, supabasePublishableKey, supabaseUrl]);
  useEffect(() => {
    const initial = window.setTimeout(() => setNow(Date.now()), 0);
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => { window.clearTimeout(initial); window.clearInterval(id); };
  }, []);
  useEffect(() => { if (!loading && messages.length) bottomRef.current?.scrollIntoView({block:"end"}); }, [loading, messages.length]);

  const visibleMembers = useMemo(() => members.filter(member =>
    (member.username ?? "").toLowerCase().includes(memberSearch.toLowerCase())
  ), [members, memberSearch]);
  const replyMessage = messages.find(message => message.id === replyTo) ?? null;

  function formatSelection(ref: React.RefObject<HTMLTextAreaElement | null>, value: string, marker: string, setter: (next:string)=>void) {
    const element = ref.current;
    if (!element) return;
    const start = element.selectionStart, end = element.selectionEnd;
    const selected = value.slice(start,end);
    setter(value.slice(0,start)+marker+selected+marker+value.slice(end));
    window.requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(start+marker.length,start+marker.length+selected.length);
    });
  }
  async function runAction(action: () => Promise<{ok:boolean;error?:string}>, success?:()=>void) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const result = await action();
      if (!result.ok) setError(result.error || "No se pudo completar la acción.");
      else { success?.(); await loadData(false); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Ocurrió un error inesperado."); }
    finally { setBusy(false); }
  }
  async function submitMessage() {
    const body = draft.trim();
    if (!body || busy || muted) return;
    await runAction(() => sendCommunityMessage(body,replyTo,isAdmin && announcement), () => {
      setDraft(""); setReplyTo(null); setAnnouncement(false);
      nearBottom.current = true;
      bottomRef.current?.scrollIntoView({behavior:"smooth",block:"end"});
    });
  }
  async function saveEdit(id:number) {
    await runAction(() => editCommunityMessage(id,editDraft), () => {setEditingId(null);setEditDraft("");});
  }
  async function removeMessage(id:number) {
    if (!window.confirm("¿Eliminar este mensaje?")) return;
    await runAction(() => deleteCommunityMessage(id));
  }
  async function react(id:number,emoji:string) {
    if (busy || muted) return;
    setBusy(true); setError("");
    try {
      const result = await toggleCommunityReaction(id,emoji);
      if (!result.ok) setError(result.error);
      else setReactions(current => {
        const exists = current.some(item => item.message_id===id && item.user_id===currentUserId && item.emoji===emoji);
        return result.active && !exists ? [...current,{message_id:id,user_id:currentUserId,emoji}] :
          !result.active ? current.filter(item => !(item.message_id===id && item.user_id===currentUserId && item.emoji===emoji)) : current;
      });
    } catch(cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar la reacción."); }
    finally { setBusy(false); }
  }
  async function loadOlder() {
    if (loadingOlder || !messages[0]) return;
    setLoadingOlder(true);
    const container=scrollRef.current, oldHeight=container?.scrollHeight ?? 0;
    try {
      const supabase=createClient(supabaseUrl, supabasePublishableKey);
      const {data,error:queryError}=await supabase.from("community_messages").select(SELECT_MESSAGE).lt("id",messages[0].id).order("id",{ascending:false}).limit(100);
      if(queryError) throw queryError;
      const older=(data ?? []).slice().reverse() as Message[];
      if(older.length) {
        const ids=older.map(row=>row.id);
        const {data:oldReactions,error:reactionError}=await supabase.from("community_message_reactions").select("message_id,user_id,emoji").in("message_id",ids);
        if(reactionError) throw reactionError;
        setReactions(current=>[...current,...(oldReactions ?? []) as Reaction[]]);
        setMessages(current=>[...older,...current]);
      }
      setHasMore(older.length===100);
      window.requestAnimationFrame(()=>{if(container)container.scrollTop+=container.scrollHeight-oldHeight;});
    } catch(cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar mensajes anteriores."); }
    finally { setLoadingOlder(false); }
  }
  function handleScroll() {
    const element=scrollRef.current;
    if(!element)return;
    const atBottom=element.scrollHeight-element.scrollTop-element.clientHeight<120;
    nearBottom.current=atBottom;
    if(atBottom){setNewMessages(false);void markCommunityChatRead();}
  }
  async function moderate(member:Member, action:"mute"|"unmute"|"block"|"unblock") {
    if(action==="block"&&!window.confirm("¿Bloquear a "+member.username+" para impedirle participar en el chat?"))return;
    const until=action==="mute"?new Date(Date.now()+60*60*1000).toISOString():null;
    await runAction(()=>setCommunityUserRestriction(member.user_id,action,until));
  }
  async function assignBadge(member:Member) {
    const id=Number(badgeSelections[member.user_id]); if(!id)return;
    await runAction(()=>assignCommunityBadge(member.user_id,id),()=>setBadgeSelections(current=>({...current,[member.user_id]:""})));
  }
  async function createBadge() {
    if(newBadgeName.trim().length<2)return;
    await runAction(()=>createCommunityBadge(newBadgeName.trim(),newBadgeColor),()=>setNewBadgeName(""));
  }
  async function saveBadge(badge:Badge) {
    const value=badgeDrafts[badge.id]??{name:badge.name,color:badge.color};
    await runAction(()=>updateCommunityBadge(badge.id,value.name,value.color),()=>setBadgeDrafts(current=>{const next={...current};delete next[badge.id];return next;}));
  }
  async function deleteBadge(badge:Badge) {
    if(!window.confirm("¿Eliminar el distintivo «"+badge.name+"» y retirarlo de todos los usuarios?"))return;
    await runAction(()=>deleteCommunityBadge(badge.id));
  }
  async function removeBadge(member:Member,badge:Badge) {
    await runAction(()=>unassignCommunityBadge(member.user_id,badge.id));
  }

  return <main className={styles.page}>
    <header className={styles.heading}>
      <div><p className={styles.eyebrow}>COMUNIDAD SUPÉRATE</p><h1>Chat grupal</h1><p className={styles.subtitle}>Un espacio para conversar y compartir experiencias con la comunidad.</p></div>
      {isAdmin?<button className={styles.secondaryButton} type="button" onClick={()=>setShowMembers(value=>!value)}>{showMembers?"Ocultar administración":"Administrar comunidad"}</button>:null}
    </header>

    {showMembers&&isAdmin?<section className={styles.membersPanel}>
      <div className={styles.membersHeading}><div><h2>Administración de la comunidad</h2><p>Gestiona participantes, restricciones y distintivos. Cada usuario puede tener varios distintivos.</p></div><input value={memberSearch} onChange={event=>setMemberSearch(event.target.value)} placeholder="Buscar usuario" aria-label="Buscar usuario"/></div>
      <div className={styles.memberList}>{visibleMembers.map(member=><div className={styles.memberRow} key={member.user_id}>
        <div className={styles.memberInfo}><strong>{member.username}</strong>
          <UserBadges userId={member.user_id} assignments={assignments} catalog={badges} onRemove={badge=>void removeBadge(member,badge)}/>
          {badges.length?<div className={styles.assignBadgeRow}><select aria-label={"Distintivo para "+member.username} value={badgeSelections[member.user_id]??""} onChange={event=>setBadgeSelections(current=>({...current,[member.user_id]:event.target.value}))}><option value="">Asignar distintivo…</option>{badges.filter(b=>!assignments.some(a=>a.user_id===member.user_id&&a.badge_id===b.id)).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select><button type="button" disabled={busy||!badgeSelections[member.user_id]} onClick={()=>void assignBadge(member)}>Asignar</button></div>:null}
        </div>
        <div className={styles.memberActions}>{member.blocked_at?<button type="button" disabled={busy} onClick={()=>void moderate(member,"unblock")}>Desbloquear</button>:<>{member.muted_until&&(now === null || new Date(member.muted_until).getTime()>now)?<button type="button" disabled={busy} onClick={()=>void moderate(member,"unmute")}>Quitar silencio</button>:<button type="button" disabled={busy} onClick={()=>void moderate(member,"mute")}>Silenciar 1 h</button>}<button type="button" className={styles.dangerButton} disabled={busy} onClick={()=>void moderate(member,"block")}>Bloquear</button></>}</div>
      </div>)}{!visibleMembers.length?<p className={styles.empty}>No se encontraron participantes.</p>:null}</div>
      <div className={styles.badgeAdmin}><h3>Distintivos disponibles</h3><p>Crea y administra etiquetas visibles junto al nombre de cada participante.</p>
        <div className={styles.createBadgeRow}><input value={newBadgeName} onChange={event=>setNewBadgeName(event.target.value)} maxLength={30} placeholder="Nombre del distintivo" aria-label="Nombre del nuevo distintivo"/><input type="color" value={newBadgeColor} onChange={event=>setNewBadgeColor(event.target.value)} aria-label="Color del distintivo"/><button type="button" disabled={busy||newBadgeName.trim().length<2} onClick={()=>void createBadge()}>Crear distintivo</button></div>
        <div className={styles.badgeCatalog}>{badges.map(badge=>{const value=badgeDrafts[badge.id]??{name:badge.name,color:badge.color};return <div className={styles.badgeCatalogRow} key={badge.id}><input value={value.name} maxLength={30} aria-label={"Nombre de "+badge.name} onChange={event=>setBadgeDrafts(current=>({...current,[badge.id]:{...value,name:event.target.value}}))}/><input type="color" value={value.color} aria-label={"Color de "+badge.name} onChange={event=>setBadgeDrafts(current=>({...current,[badge.id]:{...value,color:event.target.value}}))}/><button type="button" disabled={busy} onClick={()=>void saveBadge(badge)}>Guardar</button><button type="button" className={styles.dangerButton} disabled={busy} onClick={()=>void deleteBadge(badge)}>Eliminar</button></div>})}{!badges.length?<p className={styles.empty}>Todavía no hay distintivos.</p>:null}</div>
      </div>
    </section>:null}

    {pinned.length?<section className={styles.pinnedPanel} aria-label="Mensajes fijados"><strong>Mensajes fijados</strong>{pinned.map(message=><p key={message.id}><span>{message.author_username}{message.author_is_admin?<Crown/>:null}:</span>{" "}{renderCommunityMessage(message.body??"")}</p>)}</section>:null}

    <section className={styles.chatCard} aria-label="Conversación grupal">
      <div className={styles.chatTopbar}><div className={styles.chatStatus}><span/>{realtimeState}</div><span className={styles.chatHint}>Chat general · Texto y formato</span></div>
      {loading?<div className={styles.emptyConversation}><span>✦</span><h2>Preparando el chat</h2><p>Cargando la conversación…</p></div>:loadError?<div className={styles.emptyConversation}><span>!</span><h2>No se pudo cargar el chat</h2><p>{loadError}</p><button type="button" onClick={()=>void loadData(true)}>Reintentar</button></div>:<div className={styles.messages} ref={scrollRef} onScroll={handleScroll}>
        {hasMore?<button type="button" className={styles.loadOlder} disabled={loadingOlder} onClick={()=>void loadOlder()}>{loadingOlder?"Cargando…":"Cargar mensajes anteriores"}</button>:null}
        {!messages.length?<div className={styles.emptyConversation}><span>✦</span><h2>Inicia la conversación</h2><p>Envía el primer mensaje a la comunidad Supérate.</p></div>:messages.map((message,index)=>{
          const previous=messages[index-1], showDate=!previous||new Date(previous.created_at).toDateString()!==new Date(message.created_at).toDateString();
          const own=message.author_user_id===currentUserId, reply=message.reply_to_id?messages.find(m=>m.id===message.reply_to_id):null;
          const grouped=EMOJIS.map(emoji=>({emoji,count:reactions.filter(r=>r.message_id===message.id&&r.emoji===emoji).length,active:reactions.some(r=>r.message_id===message.id&&r.emoji===emoji&&r.user_id===currentUserId)})).filter(item=>item.count);
          return <div key={message.id}>{showDate?<div className={styles.dateDivider}><span>{safeDate(message.created_at,{day:"numeric",month:"short",year:"numeric"})}</span></div>:null}
            <article className={styles.message+" "+(own?styles.ownMessage:"")+" "+(message.is_announcement?styles.announcement:"")}>
              <div className={styles.messageMeta}><strong>{message.author_username}</strong>{message.author_is_admin?<Crown/>:null}<UserBadges userId={message.author_user_id} assignments={assignments} catalog={badges}/>{message.is_announcement?<span className={styles.announcementTag}>Comunicado</span>:null}<time dateTime={message.created_at}>{safeDate(message.created_at,{hour:"2-digit",minute:"2-digit"})}</time></div>
              {reply?<div className={styles.replyQuote}><strong>{reply.author_username}</strong><span>{reply.deleted_at?"Mensaje eliminado":renderCommunityMessage(reply.body??"")}</span></div>:null}
              {editingId===message.id?<div className={styles.editBox}><div className={styles.formatToolbar}><button type="button" onClick={()=>formatSelection(editRef,editDraft,"*",setEditDraft)}><strong>B</strong></button><button type="button" onClick={()=>formatSelection(editRef,editDraft,"_",setEditDraft)}><em>I</em></button><button type="button" onClick={()=>formatSelection(editRef,editDraft,"~",setEditDraft)}><s>S</s></button><button type="button" onClick={()=>formatSelection(editRef,editDraft,"`",setEditDraft)}>`</button><button type="button" onClick={()=>formatSelection(editRef,editDraft,"!",setEditDraft)}>Aa</button></div><textarea ref={editRef} value={editDraft} maxLength={2000} onChange={event=>setEditDraft(event.target.value)}/><div>{editDraft.trim()?<div className={styles.formatPreview}><span>Vista previa</span><p>{renderCommunityMessage(editDraft)}</p></div>:null}</div><div><button type="button" disabled={busy||!editDraft.trim()} onClick={()=>void saveEdit(message.id)}>Guardar</button><button type="button" onClick={()=>setEditingId(null)}>Cancelar</button></div></div>:<p className={message.deleted_at?styles.deletedText:styles.messageBody}>{message.deleted_at?"Este mensaje fue eliminado.":renderCommunityMessage(message.body??"")}{message.edited_at&&!message.deleted_at?<span className={styles.edited}> · Editado</span>:null}</p>}
              {!message.deleted_at&&editingId!==message.id?<><div className={styles.reactions}>{grouped.map(item=><button key={item.emoji} type="button" className={item.active?styles.reactionActive:""} disabled={busy||muted} onClick={()=>void react(message.id,item.emoji)}>{item.emoji} {item.count}</button>)}</div><div className={styles.messageActions}><div className={styles.emojiActions}>{EMOJIS.map(emoji=><button key={emoji} type="button" disabled={busy||muted} aria-label={"Reaccionar "+emoji} onClick={()=>void react(message.id,emoji)}>{emoji}</button>)}</div><button type="button" onClick={()=>{setReplyTo(message.id);draftRef.current?.focus();}}>Responder</button>{own?<button type="button" onClick={()=>{setEditingId(message.id);setEditDraft(message.body??"");}}>Editar</button>:null}{isAdmin?<button type="button" disabled={busy} onClick={()=>void runAction(()=>setCommunityMessageFlags(message.id,!message.pinned_at,!!message.is_announcement))}>{message.pinned_at?"Desfijar":"Fijar"}</button>:null}{canManageCommunications?<button type="button" disabled={busy} onClick={()=>void runAction(()=>setCommunityMessageFlags(message.id,!!message.pinned_at,!message.is_announcement))}>{message.is_announcement?"Quitar comunicado":"Marcar comunicado"}</button>:null}{(own||isAdmin)?<button type="button" className={styles.deleteAction} disabled={busy} onClick={()=>void removeMessage(message.id)}>Eliminar</button>:null}</div></>:null}
            </article>
          </div>;
        })}{newMessages?<button type="button" className={styles.newMessages} onClick={()=>{setNewMessages(false);bottomRef.current?.scrollIntoView({behavior:"smooth"});nearBottom.current=true;void markCommunityChatRead();}}>Hay mensajes nuevos · Ver últimos</button>:null}<div ref={bottomRef}/>
      </div>}
      <div className={styles.composer}>
        {muted?<p className={styles.error}>Tu participación está silenciada hasta {safeDate(mutedUntil,{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}.</p>:null}
        {replyMessage?<div className={styles.replyingTo}><span>Respondiendo a <strong>{replyMessage.author_username}</strong></span><button type="button" aria-label="Cancelar respuesta" onClick={()=>setReplyTo(null)}>×</button></div>:null}
        {canManageCommunications?<label className={styles.announcementCheck}><input type="checkbox" checked={announcement} onChange={event=>setAnnouncement(event.target.checked)}/> Publicar como comunicado oficial</label>:null}
        <div className={styles.formatToolbar} aria-label="Formato del texto"><button type="button" disabled={muted} aria-label="Negrita" onClick={()=>formatSelection(draftRef,draft,"*",setDraft)}><strong>B</strong></button><button type="button" disabled={muted} aria-label="Cursiva" onClick={()=>formatSelection(draftRef,draft,"_",setDraft)}><em>I</em></button><button type="button" disabled={muted} aria-label="Tachado" onClick={()=>formatSelection(draftRef,draft,"~",setDraft)}><s>S</s></button><button type="button" disabled={muted} aria-label="Monoespaciado" onClick={()=>formatSelection(draftRef,draft,"`",setDraft)}>`</button><button type="button" disabled={muted} aria-label="Mayúsculas" onClick={()=>formatSelection(draftRef,draft,"!",setDraft)}>Aa</button></div>
        <p className={styles.formatHint}>Formato: *negrita* · _cursiva_ · ~tachado~ · `monoespaciado` · !MAYÚSCULAS!</p>
        <textarea ref={draftRef} value={draft} onChange={event=>setDraft(event.target.value)} onKeyDown={event=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();void submitMessage();}}} maxLength={2000} disabled={muted||loading||!!loadError} placeholder={muted?"No puedes enviar mensajes temporalmente…":"Escribe un mensaje… (Enter para enviar, Mayús+Enter para salto de línea)"}/>
        {draft.trim()?<div className={styles.formatPreview}><span>Vista previa</span><p>{renderCommunityMessage(draft)}</p></div>:null}
        {error?<p className={styles.error} role="alert">{error}</p>:null}
        <div className={styles.composerFooter}><span>Como <strong>{currentUsername}</strong> · Máximo 2000 caracteres</span><button type="button" disabled={busy||muted||loading||!!loadError||!draft.trim()} onClick={()=>void submitMessage()}>{busy?"Enviando…":"Enviar"}</button></div>
      </div>
    </section>
  </main>;
}
