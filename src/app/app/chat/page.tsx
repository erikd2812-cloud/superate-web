import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import CommunityChat from "@/components/community-chat";

export const metadata = {
  title: "Chat grupal | Supérate",
};

export default async function CommunityChatPage() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  const userId = typeof authData?.claims?.sub === "string" ? authData.claims.sub : "";
  if (authError || !authData?.claims || !userId) redirect("/login");

  const email = typeof authData.claims.email === "string" ? authData.claims.email.toLowerCase() : "";
  const isAdmin = email === "edavid021129@gmail.com";

  const [{ data: access }, { data: restriction }] = await Promise.all([
    supabase.from("user_access").select("status, username").eq("user_id", userId).maybeSingle(),
    supabase.from("community_chat_restrictions").select("muted_until, blocked_at").eq("user_id", userId).maybeSingle(),
  ]);

  if (access?.status !== "approved") redirect("/pending");

  if (restriction?.blocked_at && !isAdmin) {
    return (
      <main className="shell workspace">
        <p className="eyebrow">COMUNIDAD SUPÉRATE</p>
        <h1>Acceso al chat <span>restringido.</span></h1>
        <section className="workspace-panel">
          <h2>No puedes participar en este chat</h2>
          <p>El administrador ha restringido tu acceso a la conversación grupal. Si crees que se trata de un error, ponte en contacto con el administrador de Supérate.</p>
        </section>
      </main>
    );
  }

  const username = typeof access.username === "string" ? access.username : "";
  if (!username) {
    return (
      <main className="shell workspace">
        <p className="eyebrow">COMUNIDAD SUPÉRATE</p>
        <h1>Completa tu <span>cuenta.</span></h1>
        <section className="workspace-panel">
          <p>Necesitas tener un nombre de usuario configurado para participar en el chat.</p>
        </section>
      </main>
    );
  }

  const { data: newestMessages, error: messagesError } = await supabase
    .from("community_messages")
    .select("id, author_user_id, author_username, author_is_admin, body, reply_to_id, is_announcement, pinned_at, created_at, edited_at, deleted_at")
    .order("id", { ascending: false })
    .limit(100);

  if (messagesError) {
    return (
      <main className="shell workspace">
        <p className="eyebrow">COMUNIDAD SUPÉRATE</p>
        <h1>Chat grupal</h1>
        <section className="workspace-panel">
          <h2>No se pudo cargar la conversación</h2>
          <p>Vuelve a intentarlo en unos momentos. Si el problema continúa, informa al administrador.</p>
        </section>
      </main>
    );
  }

  const initialMessages = (newestMessages ?? []).reverse();
  const { data: pinnedRows } = await supabase
    .from("community_messages")
    .select("id, author_user_id, author_username, author_is_admin, body, reply_to_id, is_announcement, pinned_at, created_at, edited_at, deleted_at")
    .not("pinned_at", "is", null)
    .is("deleted_at", null)
    .order("pinned_at", { ascending: false })
    .limit(100);
  const initialPinnedMessages = (pinnedRows ?? []) as typeof initialMessages;
  const messageIds = initialMessages.map((message) => message.id);
  const { data: initialReactions } = messageIds.length
    ? await supabase.from("community_message_reactions").select("message_id, user_id, emoji").in("message_id", messageIds)
    : { data: [] };

  const { data: memberRows } = isAdmin
    ? await supabase.rpc("community_get_members")
    : { data: [] };

  const [{ data: badgeRows }, { data: userBadgeRows }] = await Promise.all([
    supabase.from("community_badges").select("id, name, color").order("name"),
    supabase.from("community_user_badges").select("user_id, badge_id"),
  ]);

  return (
    <CommunityChat
      initialMessages={initialMessages}
      initialPinnedMessages={initialPinnedMessages}
      initialReactions={initialReactions ?? []}
      currentUserId={userId}
      currentUsername={username}
      isAdmin={isAdmin}
      members={memberRows ?? []}
      badges={badgeRows ?? []}
      initialUserBadges={userBadgeRows ?? []}
      mutedUntil={restriction?.muted_until ?? null}
    />
  );
}
