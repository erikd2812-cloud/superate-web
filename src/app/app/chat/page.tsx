import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import CommunityChatV2 from "@/components/community-chat-v2";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

export const metadata = { title: "Chat grupal | Supérate" };

export default async function CommunityChatPage() {
  const supabase = await createClient();
  const { url: supabaseUrl, publishableKey: supabasePublishableKey } = getSupabasePublicEnv();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const userId = typeof claims?.sub === "string" ? claims.sub : "";
  if (error || !userId) redirect("/login");

  const [{ data: canManageChat }, { data: canManageCommunications }] = await Promise.all([
    supabase.rpc("has_app_permission", { p_area: "CHAT", p_level: "MANAGE" }),
    supabase.rpc("has_app_permission", { p_area: "COMMUNICATIONS", p_level: "MANAGE" }),
  ]);
  const isAdmin = canManageChat === true;

  const { data: access, error: accessError } = await supabase
    .from("user_access")
    .select("status, username")
    .eq("user_id", userId)
    .maybeSingle();

  if (accessError || access?.status !== "approved") redirect("/pending");

  const { data: restriction } = await supabase
    .from("community_chat_restrictions")
    .select("muted_until, blocked_at")
    .eq("user_id", userId)
    .maybeSingle();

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

  const username = typeof access.username === "string" ? access.username.trim() : "";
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

  return (
    <CommunityChatV2
      currentUserId={userId}
      currentUsername={username}
      isAdmin={isAdmin}
      canManageCommunications={canManageCommunications === true}
      mutedUntil={restriction?.muted_until ?? null}
      supabaseUrl={supabaseUrl}
      supabasePublishableKey={supabasePublishableKey}
    />
  );
}
